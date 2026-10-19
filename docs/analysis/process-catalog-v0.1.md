# Process Catalog & Business Rules — v0.1 (TASK-003)

**Trạng thái:** DRAFT — NOT APPROVED · **Ngày:** 18/10/2026
**Phạm vi:** **003a** — tài chính + cư dân: P-01…P-05, P-15 (đã xác nhận 18/10/2026: BR-105, BR-401, BR-403, BR-504, BR-505, O-01…O-10). **003b** — vận hành: P-06…P-14, P-16 (Phần 003b, từ §11).
**Không phải** SRS/ERD/API/kiến trúc. Đầu vào: [boundary v0.1](business-domain-and-boundary-v0.1.md) (§5, §7, §14), [decision-log](../../research/decision-log.md), khảo sát S01 (Phần A, B) và quy trình S02 (L24–113). Cách đọc nhãn: FACT = tôi đã đọc nguồn và nguồn có ghi · SOURCE CLAIM = lời khảo sát/quy trình chưa xác nhận hiện hành · ASSUMPTION · PROPOSAL · USER DECISION.

> **Lưu ý nguồn (FACT về nguồn):** S01 là khảo sát một người, các câu chọn nhiều đáp án có thể thuộc nhiều dự án/thời kỳ (A01); B8d "không rõ nghĩa"; B11 không có trả lời; S02 không rõ hiệu lực (A02). Vì vậy mọi quy trình dưới đây là **thiết kế đề xuất dựa trên lời khai**, không phải as-is đã xác thực.

---

## 0. Quy ước

| Mục | Quy ước |
|---|---|
| Mã quy tắc | **BR-xxx** (BR = business rule). Khác với R01–R10 trong [02](../../research/gptwork-synthesis/02-discovery-synthesis.md); nơi nào kế thừa thì ghi "← R0x" |
| Mã ngoại lệ | **EX-xxx**, gắn với quy trình |
| Mã trạng thái | **ST-xx** cho vòng đời đối tượng (§7) |
| Nhãn nguồn | Mỗi BR có nhãn và nguồn (S01 mã câu, S02 dòng, boundary §, D-xxx) |
| Số liệu | Giá trị trong ngoặc như (1 kỳ) là giữ chỗ, không phải số liệu nghiệp vụ |
| Actor | Mã A-xx, X-xx theo [boundary §3](business-domain-and-boundary-v0.1.md) |

---

## 1. P-01 — Khai báo và biến động cư trú (L1, L2)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Biết ai gắn với căn nào, vai trò gì, từ ngày nào đến ngày nào; giữ lịch sử |
| Actor | A-05 Hành chính/CSKH (chủ trì), A-04 Trưởng/phó BQL (duyệt), A-01 Chủ sở hữu, A-02 Người thuê, A-03 Thành viên; X-02 CĐT (nguồn bàn giao) |
| Trigger | (a) CĐT bàn giao dữ liệu ban đầu; (b) cư dân khai báo mới/thay đổi; (c) rà soát định kỳ; (d) hợp đồng thuê kết thúc / chuyển nhượng |
| Input | Khai báo, hồ sơ bàn giao, hồ sơ giao dịch hợp lệ; thông tin liên hệ, danh sách người ở, ngày bắt đầu/kết thúc |
| Output | Quan hệ cư trú hiệu lực (ST-01); lịch sử; thông báo cho người liên quan; tài khoản/quyền gắn theo quan hệ |

```mermaid
flowchart TD
  S(["Bắt đầu: có khai báo / bàn giao / thay đổi"]) --> A["A-05 tiếp nhận hồ sơ"]
  A --> B{"Hồ sơ đủ và khớp<br/>với căn hộ?"}
  B -- "Không" --> B1["Trả lại yêu cầu bổ sung<br/>(EX-101)"] --> A
  B -- "Có" --> C{"Loại thay đổi?"}
  C -- "Mới / thêm người" --> D["Tạo quan hệ cư trú<br/>trạng thái Chờ duyệt"]
  C -- "Đổi chủ / đổi người thuê" --> E["Kết thúc quan hệ cũ<br/>(ngày kết thúc), tạo quan hệ mới<br/>liên kết hồ sơ cũ"]
  C -- "Rời đi / hết hạn" --> F["Ghi ngày kết thúc"]
  D --> G["A-04 duyệt (xác nhận đã kiểm hồ sơ)"]
  E --> G
  F --> G
  G --> H{"Duyệt?"}
  H -- "Từ chối" --> H1["Ghi lý do; quan hệ Bị từ chối"]
  H -- "Đồng ý" --> I["Hiệu lực quan hệ cư trú<br/>thu hồi/cấp quyền app, QR, thẻ"]
  I --> J["Gửi thông báo L8 cho người liên quan"]
  J --> K(["Kết thúc"])
  H1 --> K
```

**Quy tắc (BR):**

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-101 | Một căn có thể có nhiều quan hệ cư trú cùng lúc (nhiều người thuê/người ở cùng); mỗi quan hệ có ngày bắt đầu, ngày kết thúc (có thể trống), loại (chủ / thuê / ở cùng) | SOURCE CLAIM · S01 A2, A3a ← R01–R02 |
| BR-102 | Khi đổi chủ/thuê: **kết thúc hiệu lực** quan hệ cũ, **giữ lịch sử**, tạo quan hệ mới có liên kết quan hệ cũ. Không xóa | SOURCE CLAIM · S01 A3b; D-chốt Q05 mặc định |
| BR-103 | Cá nhân, quan hệ cư trú và tài khoản ứng dụng là ba đối tượng tách biệt; quyền app theo quan hệ **đang hiệu lực** | PROPOSAL · [S03] L55–61; boundary §2.1 |
| BR-104 | Tạo, xác nhận, cập nhật hồ sơ do vị trí được phép (xem BR-105). Chủ sở hữu do BQL xác minh theo hồ sơ bàn giao và **ghi nhận đã kiểm**; không lưu bản sao giấy tờ nếu không cần (PII) | SOURCE CLAIM · S01 A4a–c; USER DECISION D-026 (§14.1) |
| BR-105 | Quyền theo vị trí (đề xuất tạm, chưa phải ma trận RBAC): **tạo** = Trưởng/phó BQL, Hành chính/CSKH; **xác nhận/duyệt** = Trưởng/phó BQL, Hành chính/CSKH; **cập nhật** = như tạo; **Kế toán** chỉ xem. Khảo sát còn liệt kê Kế toán/thủ quỹ và BQT/CĐT được tạo/cập nhật — **không áp** | SOURCE CLAIM S01 A4a–c (danh sách rộng hơn) → PROPOSAL thu hẹp theo nguyên tắc quyền tối thiểu (D-018: BQT không sửa dữ liệu vận hành) |
| BR-106 | Khi quan hệ kết thúc, hệ thống **tự thu hồi quyền app, QR, thẻ (V1)** gắn với quan hệ đó từ ngày kết thúc; người cũ không xem phí kỳ sau | USER DECISION D-026 (§14.1) |
| BR-107 | **Nợ gắn với căn hộ**, không gắn với cá nhân; việc truy thu giữa chủ cũ và mới nằm ngoài hệ thống | ASSUMPTION (D-026) — chờ BQL |
| BR-108 | Rà soát danh sách cư dân định kỳ (giữ chỗ: 3 tháng/lần) **và** cập nhật khi có thay đổi phát sinh; hệ thống nhắc rà soát | SOURCE CLAIM · S02 L52 (3 tháng/lần), S01 A6; C01 |
| BR-109 | Hệ thống **không thay thế** đăng ký cư trú/tạm trú của nhà nước; chỉ ghi trạng thái "đã hướng dẫn / đã xác nhận trong phạm vi BQL phụ trách" | SOURCE CLAIM · S01 A7, S02 L40; BA-04 |
| BR-110 | Hồ sơ gồm: thông tin căn hộ và tình trạng sử dụng, liên hệ chủ/thuê, danh sách người cư trú và quan hệ, thời gian bắt đầu/kết thúc, phương tiện/thẻ (qua V1), tình trạng hồ sơ bàn giao/tạm trú | SOURCE CLAIM · S01 A2 |
| BR-111 | Mọi thao tác tạo/sửa/kết thúc ghi vào nhật ký bất biến (L9) kèm người thực hiện và lý do | PROPOSAL · proposal L9 |

**Ngoại lệ:**

| Mã | Tình huống | Xử lý đề xuất |
|---|---|---|
| EX-101 | Hồ sơ thiếu/không khớp | Trả lại, quan hệ chưa hiệu lực |
| EX-102 | Hai quan hệ chủ sở hữu chồng thời gian trên cùng căn (đồng sở hữu hay nhập sai?) | Cho phép nhiều chủ cùng lúc nếu loại = "đồng sở hữu" có ghi chú; ngược lại chặn và chuyển A-04 quyết định (ASSUMPTION) |
| EX-103 | Một người có nhiều căn | Cho phép (một cá nhân, nhiều quan hệ) — S01 A3a không loại trừ |
| EX-104 | Cư dân rời đi nhưng BQL chưa biết | Rà soát định kỳ BR-108; ngày kết thúc có thể nhập hồi tố, có lý do |
| EX-105 | Ngày kết thúc hồi tố ảnh hưởng thông báo phí đã phát hành | **Không** tự sửa thông báo; chuyển sang P-05 (điều chỉnh) |
| EX-106 | Căn hộ trống (không có quan hệ hiệu lực) | Vẫn phát sinh phí quản lý theo căn (BR-304); gắn với chủ sở hữu hồ sơ gần nhất |
| EX-107 | Quan hệ "thuê" nhưng chủ sở hữu chưa có trong hệ thống | Cho phép tạo "chủ chưa xác minh"; cảnh báo A-05 |

---

## 2. P-02 — Ghi chỉ số nước và tính tiêu thụ (L4, A3 đầu vào)

Phạm vi theo D-014/D-020: **chỉ số nước**; điện sinh hoạt ngoài; điện công cộng chi phí BQL.

| Mục | Nội dung |
|---|---|
| Mục tiêu | Có số tiêu thụ nước đúng, có ảnh, kiểm tra được, theo từng kỳ |
| Actor | A-08 Kỹ thuật (ghi + kiểm), A-06 Kế toán / A-07 Thủ quỹ (cũng được ghi theo S01), A-04 (duyệt ngoại lệ) |
| Trigger | Đến ngày chốt chỉ số của kỳ (cấu hình, hiệu lực theo ngày) |
| Input | Số đọc đồng hồ nước từng căn, ảnh mặt đồng hồ, đồng hồ tổng (nếu có) |
| Output | Bản ghi chỉ số kỳ này (ST-02), tiêu thụ = kỳ này − kỳ trước, cờ ngoại lệ, đầu vào cho P-03 và A3 |

```mermaid
flowchart TD
  S(["Đến ngày chốt chỉ số"]) --> A["A-08 nhập số đọc + ảnh<br/>(nguồn = nhập tay)"]
  A --> B{"Số mới ≥ số kỳ trước?"}
  B -- "Không" --> C{"Có lý do hợp lệ?<br/>thay/quay vòng đồng hồ"}
  C -- "Không" --> C1["Chặn lưu, yêu cầu nhập lại<br/>(EX-201)"] --> A
  C -- "Có" --> C2["Ghi số cũ-cuối, số mới-đầu<br/>+ lý do, A-04 duyệt (EX-202)"] --> D
  B -- "Có" --> D["Tính tiêu thụ = mới − cũ"]
  D --> E{"Bất thường theo quy tắc<br/>(bằng 0, tăng vọt)?"}
  E -- "Có" --> E1["Gắn cờ Cần kiểm tra<br/>(EX-203)"] --> F
  E -- "Không" --> F["Kỹ thuật kiểm tra lần hai"]
  F --> G{"Đạt?"}
  G -- "Không" --> A
  G -- "Có" --> H["Chốt chỉ số kỳ<br/>trạng thái Đã kiểm"]
  H --> I(["Chuyển sang P-03"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-201 | Tiêu thụ kỳ = chỉ số kỳ này − kỳ trước; **chặn số giảm** trừ ngoại lệ thay/quay vòng đồng hồ | SOURCE CLAIM + PROPOSAL · proposal L4; S02 chỉ số; C11 |
| BR-202 | Mỗi lần ghi **kèm ảnh** mặt đồng hồ; nguồn dữ liệu = `nhập tay` (A4 OCR/IoT giả lập về sau thêm nguồn khác, vẫn qua bước xác nhận người) | PROPOSAL · proposal L4, §3.2D, A4 |
| BR-203 | Người ghi: Kỹ thuật hoặc Kế toán/Thủ quỹ; người **kiểm tra**: Kỹ thuật. Người ghi và người kiểm tra **khác nhau** khi có thể | SOURCE CLAIM · S01 B4a–b; PROPOSAL tách vai trò |
| BR-204 | Phân biệt đồng hồ tổng và đồng hồ căn hộ; nếu có đồng hồ tổng, so tổng nhánh với đồng hồ tổng để phát hiện thất thoát | SOURCE CLAIM · S02 thống kê thất thoát; D-020 |
| BR-205 | Ngày chốt, số chữ số đồng hồ, ngưỡng bất thường là **cấu hình có hiệu lực theo ngày**, không gắn cứng | PROPOSAL · proposal §5.6 |
| BR-206 | Căn không có chỉ số kỳ này (không ghi được): không tự tính bằng 0; đánh dấu **Thiếu chỉ số**, tính tạm theo quy tắc cấu hình (giữ chỗ: không tính tiền nước, chờ bổ sung) rồi điều chỉnh kỳ sau | ASSUMPTION |
| BR-207 | Bản ghi chỉ số đã khóa kỳ chỉ sửa qua điều chỉnh có lý do (P-05), không ghi đè | PROPOSAL · proposal §5.3 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-201 | Số giảm không rõ lý do | Chặn lưu, nhập lại |
| EX-202 | Thay đồng hồ / quay vòng số | Ghi số cuối đồng hồ cũ, số đầu đồng hồ mới, lý do; Trưởng/phó BQL duyệt |
| EX-203 | Bằng 0 kéo dài hoặc tăng vọt | Cờ "Cần kiểm tra"; không gọi là rò rỉ đã xác nhận (A3) |
| EX-204 | Căn trống / chủ không cho vào | Ghi "không tiếp cận được", dùng BR-206 |
| EX-205 | Chuyển nhà giữa kỳ | Chốt chỉ số tại ngày chuyển (đọc bổ sung), chia kỳ; phí tính theo từng quan hệ nhưng nợ vẫn gắn căn (BR-107) — ASSUMPTION |
| EX-206 | Ảnh mờ/không đọc được | Từ chối bản ghi, chụp lại |

---

## 3. P-03 — Lập và phát hành thông báo phí (L3, BQT duyệt theo D-018)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Mỗi căn nhận đúng khoản phải đóng của kỳ, đúng hạn, đã được duyệt |
| Actor | A-06 Kế toán (lập), A-04 Trưởng/phó BQL (kiểm + duyệt), A-13 BQT (duyệt tiếp, cấu hình bật/tắt), A-07 Thủ quỹ |
| Trigger | Đã chốt chỉ số kỳ (P-02) và cấu hình phí có hiệu lực |
| Input | Biểu phí hiệu lực, diện tích căn hộ, số xe theo loại (từ P-15), chỉ số nước đã kiểm, khoản thủ công (ví dụ phí tiện ích ghi tay) |
| Output | Thông báo phí kỳ (ST-03) theo từng căn; khoản phải thu (công nợ); thông báo đến cư dân (L8) |

```mermaid
flowchart TD
  S(["Chốt chỉ số kỳ xong"]) --> A["A-06 tạo dự thảo hàng loạt<br/>(phí quản lý, xe, nước, khoản thủ công)"]
  A --> B["Hệ thống tính theo biểu phí hiệu lực"]
  B --> C["A-06 rà soát, sửa dự thảo"]
  C --> D["Kiểm tra: A-04 + A-06 đối chiếu"]
  D --> E{"Đạt?"}
  E -- "Không" --> C
  E -- "Có" --> F["A-04 phê duyệt phát hành"]
  F --> G{"Bước BQT bật?"}
  G -- "Có" --> H["A-13 duyệt"]
  H --> I{"BQT đồng ý?"}
  I -- "Không" --> C
  I -- "Có" --> J
  G -- "Không" --> J["Phát hành (khóa nội dung)"]
  J --> K["Tạo khoản phải thu từng căn<br/>hạn thanh toán (cấu hình)"]
  K --> L["Gửi thông báo qua L8 + ghi trạng thái gửi/đọc"]
  L --> M(["Chuyển sang P-04"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-301 | Các loại phí ban đầu: phí quản lý vận hành, phí gửi xe, tiền nước, phí tiện ích/dịch vụ riêng (**ghi thủ công**, U1 không tính phí — D-025), khoản thu khác theo thỏa thuận/nghị quyết. **Tiền điện sinh hoạt: ngoài** (loại "điện căn hộ" có sẵn nhưng **tắt**, bật nếu BQL thu hộ qua hợp đồng tổng) | SOURCE CLAIM · S01 B1; USER DECISION D-014, D-025, §14.1 |
| BR-302 | **Phí quản lý = diện tích × đơn giá/m² (theo cấu hình)**; diện tích loại nào (thông thủy hay tim tường) là tham số của căn hộ, ghi rõ loại; không tự nâng thành thông thủy | SOURCE CLAIM · S01 B2a; proposal §4.2 (thông thủy — chưa đối chiếu) |
| BR-303 | **Phí gửi xe = số lượng × đơn giá theo loại phương tiện**, số lượng lấy từ xe/thẻ đang hiệu lực (P-15) | SOURCE CLAIM · S01 B2b; V1 (D-017) |
| BR-304 | **Tiền nước = tiêu thụ × đơn giá, theo bậc giá cấu hình**; phí quản lý và phí cố định vẫn tính cho căn trống | SOURCE CLAIM · S01 B2c; ASSUMPTION căn trống |
| BR-305 | Ghi riêng từng khoản (dòng) trong thông báo; **không gộp tiền nước vào phí quản lý** để dễ điều chỉnh/giải trình | SOURCE CLAIM · S04 L180 cảnh báo tranh chấp; PROPOSAL |
| BR-306 | Làm tròn, thuế/VAT, miễn giảm, phí trễ hạn: **tham số cấu hình hiệu lực theo ngày**, chưa có giá trị; mặc định: làm tròn đến đồng, không phí trễ hạn tự động | PROPOSAL; S01 không nêu |
| BR-307 | **Lập**: Kế toán/Thủ quỹ. **Kiểm tra**: Trưởng/phó BQL, Kế toán/Thủ quỹ. **Phê duyệt phát hành**: Trưởng/phó BQL, sau đó **BQT duyệt nối tiếp (bật/tắt)** | SOURCE CLAIM · S01 B5a–c; USER DECISION D-018 |
| BR-308 | Người lập và người duyệt **khác nhau** trên cùng thông báo | PROPOSAL · tách quyền |
| BR-309 | Thông báo sau phát hành **bị khóa**; chỉ thay đổi qua P-05 | PROPOSAL · proposal §5.3 |
| BR-310 | Đơn giá, hạn thanh toán (ví dụ ngày 05 hàng tháng theo thông báo mẫu), bậc nước: cấu hình với **ngày hiệu lực**; đổi giá giữa kỳ cần quy tắc chia kỳ (ASSUMPTION: áp theo ngày chốt chỉ số) | SOURCE CLAIM · handoff §7 (ngày 05, chỉ làm ngữ cảnh); PROPOSAL |
| BR-311 | Thông báo phí **không phải** hóa đơn thuế, biên nhận hay giao dịch tiền; hóa đơn thuế ngoài phạm vi | SOURCE CLAIM · [S03] L146/L256; boundary §2.3 |
| BR-312 | Thông báo phí chứa PII (tên, căn hộ, công nợ): chỉ gửi qua kênh được kiểm soát; "đã gửi" khác "đã đọc" | PROPOSAL · proposal §5.5 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-301 | Thiếu chỉ số một số căn (BR-206) | Phát hành phần còn lại hoặc chờ; Trưởng/phó BQL quyết định theo cấu hình |
| EX-302 | Căn không có diện tích/loại diện tích | Chặn phát hành căn đó, cảnh báo |
| EX-303 | Đổi giá có hiệu lực giữa kỳ | Dùng ngày chốt chỉ số; ghi chú trên thông báo |
| EX-304 | BQT từ chối | Trả về dự thảo kèm lý do; ghi nhật ký |
| EX-305 | Căn thương mại / khối khác | Ngoài phạm vi phiên bản đầu (cần khảo sát) |
| EX-306 | Hết hạn mà chưa duyệt đủ | Cảnh báo quá hạn lập; không tự phát hành |

---

## 4. P-04 — Thu tiền, đối soát thủ công và công nợ (L5)

Thanh toán thật ngoài phạm vi: hệ thống **ghi nhận** thu có chứng từ; ngân hàng/cổng thanh toán chỉ là adapter mô phỏng hoặc nhập file thủ công (BA-05).

| Mục | Nội dung |
|---|---|
| Mục tiêu | Biết căn nào đã đóng bao nhiêu, còn nợ bao nhiêu, theo khoản |
| Actor | A-07 Thủ quỹ, A-06 Kế toán, A-01/A-02 người nộp, A-04 |
| Trigger | Cư dân nộp tiền (tiền mặt, chuyển khoản, QR ngân hàng); đến hạn mà chưa nộp |
| Input | Tiền/sao kê, phiếu thu, tham chiếu căn/kỳ |
| Output | Giao dịch thu (ST-04), biên nhận, công nợ cập nhật, nhắc nợ, báo cáo công nợ |

```mermaid
flowchart TD
  S(["Cư dân nộp tiền"]) --> A{"Hình thức?"}
  A -- "Tiền mặt" --> B["A-07 nhận, lập phiếu thu"]
  A -- "Chuyển khoản / QR" --> C["Đối chiếu sao kê thủ công<br/>hoặc dòng sao kê nhập file"]
  B --> D
  C --> D{"Xác định được căn/khoản?"}
  D -- "Không" --> E["Ghi Giao dịch chưa định danh<br/>(EX-401)"]
  E --> F["Liên hệ / yêu cầu bằng chứng"]
  F --> D
  D -- "Có" --> G{"Số tiền so với phải thu?"}
  G -- "Đủ" --> H["Ghi thu, gạch nợ đủ"]
  G -- "Thiếu" --> I["Ghi thực thu, gạch nợ từng phần,<br/>giữ số còn nợ"]
  G -- "Dư" --> J["Ghi thu, phần dư thành Dư có<br/>(EX-402)"]
  H --> K["Phát biên nhận"]
  I --> K
  J --> K
  K --> L["Cập nhật công nợ + báo cáo"]
  L --> M(["Hết hạn mà còn nợ? → nhắc nợ"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-401 | Ghi nhận thu **bằng số thực thu**, gạch nợ **từng phần**; không yêu cầu "đóng đủ mới ghi nhận" | SOURCE CLAIM (B8a có cả ba đáp án) → PROPOSAL chọn đáp án 1 · S01 B8a; [S07] L18; C04 |
| BR-402 | Thứ tự phân bổ một khoản thu vào nhiều khoản nợ của căn: **khoản cũ nhất trước**; trong kỳ: nước → xe → phí quản lý → khác (giữ chỗ, cấu hình) | PROPOSAL; ASSUMPTION |
| BR-403 | Phần dư là **Dư có của căn**; xử lý: chuyển kỳ sau **mặc định tự bù**; hoàn trả hoặc bù khoản nợ khác khi có đề nghị và được Trưởng/phó BQL xác nhận | SOURCE CLAIM · S01 B8b (4 phương án) → PROPOSAL |
| BR-404 | Xác nhận tiền đã nhận bằng: phiếu thu tiền mặt, sao kê đối chiếu thủ công, thông báo ngân hàng/cổng (mô phỏng); bản ghi **luôn kèm chứng từ/tham chiếu** | SOURCE CLAIM · S01 B7; proposal L5 |
| BR-405 | Giao dịch không có nội dung/không định danh: ghi vào **hàng chờ chưa định danh**, không tự gạch nợ; chỉ gán sau khi có bằng chứng đối chiếu số tiền/thời điểm với khoản phải thu | SOURCE CLAIM · S01 B8c; PROPOSAL [S15] F12 |
| BR-406 | Giao dịch đã ghi **không xóa, không sửa**; sai → đảo/điều chỉnh có lý do (P-05) | PROPOSAL · proposal L5, §5.3 |
| BR-407 | Người ghi thu **khác** người duyệt đảo/điều chỉnh khi có thể; thu tiền mặt và đối soát sao kê do hai người nếu nhân sự cho phép | PROPOSAL (nhóm BQL nhỏ — cần xem) |
| BR-408 | Nhắc quá hạn: nhắc theo lịch cấu hình (trong ứng dụng + một kênh mô phỏng); **không tự cắt dịch vụ**. Việc khóa nước nêu ở S02 **không** đưa vào hệ thống | SOURCE CLAIM · S01 B10b; S02 L51; C06; boundary G-07 |
| BR-409 | Công nợ tính theo căn, theo kỳ, theo khoản; lịch sử không đổi khi đổi quan hệ cư trú | PROPOSAL · BR-107 |
| BR-410 | Báo cáo công nợ (aging theo kỳ) có sẵn cho Kế toán, Trưởng/phó BQL, BQT (xem) | PROPOSAL · proposal L9 |
| BR-411 | Thanh toán thật, xử lý thẻ, trung gian thanh toán: ngoài phạm vi | USER DECISION · BA-05 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-401 | Chuyển khoản không nội dung / không định danh | BR-405 |
| EX-402 | Đóng dư | BR-403 |
| EX-403 | Một giao dịch trả nhiều khoản/nhiều căn | Tách thành nhiều dòng phân bổ, tổng bằng số nhận; cần người xác nhận |
| EX-404 | Giao dịch trùng | Cảnh báo trùng theo (căn, số tiền, thời điểm, tham chiếu); người xác nhận |
| EX-405 | **Ghi nhầm căn hộ** (B8d khảo sát không trả lời được) | **Đảo giao dịch** và ghi lại đúng căn, cả hai có lý do; trước khóa kỳ: Kế toán + Trưởng/phó BQL duyệt; sau khóa kỳ: thêm BQT nếu bật (ASSUMPTION — Q04 diễn đạt lại chưa có đáp) |
| EX-406 | Hoàn tiền dư | Phiếu chi ngoài hệ thống; hệ thống chỉ ghi Dư có giảm, có chứng từ |
| EX-407 | Người nộp là bên thứ ba | Ghi người nộp; gạch nợ theo căn trong tham chiếu |

---

## 5. P-05 — Điều chỉnh sau phát hành (L3/L5, BQT duyệt theo D-018)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Sửa sai đơn giá/chỉ số/ghi nhầm mà vẫn truy vết được |
| Actor | A-06 Kế toán (đề nghị), A-04 Trưởng/phó BQL, A-13 BQT (nếu bật), A-07 |
| Trigger | Phát hiện sai đơn giá, chỉ số, diện tích, ghi nhầm căn, khiếu nại được xác nhận |
| Input | Yêu cầu + lý do + chứng cứ |
| Output | Bút toán điều chỉnh/đảo (ST-05), thông báo thay thế (nếu cần), nhật ký |

```mermaid
flowchart TD
  S(["Phát hiện sai sót"]) --> A["A-06 lập đề nghị điều chỉnh + lý do + chứng cứ"]
  A --> B{"Đã có tiền thu cho thông báo?"}
  B -- "Chưa" --> C["Phương án: hủy thông báo cũ<br/>và phát hành thông báo thay thế"]
  B -- "Rồi" --> D["Phương án: giữ giao dịch,<br/>lập bút toán điều chỉnh (EX-501)"]
  C --> E["A-04 duyệt"]
  D --> E
  E --> F{"Bước BQT bật?"}
  F -- "Có" --> G["A-13 duyệt"]
  G --> H{"Đồng ý?"}
  H -- "Không" --> Z["Từ chối, ghi lý do"]
  H -- "Có" --> I
  F -- "Không" --> I["Thực hiện: liên kết chứng từ cũ ↔ mới"]
  I --> J["Cập nhật công nợ; thông báo cư dân L8"]
  J --> K(["Kết thúc"])
  Z --> K
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-501 | Phân biệt: **hủy thông báo** (đối tượng thông báo) khác **điều chỉnh/đảo** (đối tượng giao dịch/công nợ). Hai thao tác không thay thế nhau | SOURCE CLAIM + PROPOSAL · S01 B9a; [S03] L146/L256; C05 |
| BR-502 | Thông báo **chưa có tiền thu**: được hủy và phát hành thay thế (phiên bản mới có liên kết bản cũ). Thông báo **đã có tiền thu**: không hủy; dùng bút toán điều chỉnh | SOURCE CLAIM B9a (thu hồi/hủy) → PROPOSAL giới hạn điều kiện |
| BR-503 | Điều chỉnh phải có **lý do, chứng cứ, người đề nghị, người duyệt**; không sửa/xóa giao dịch đã ghi | PROPOSAL · proposal L5, §5.3, D-018 |
| BR-504 | Duyệt điều chỉnh: Trưởng/phó BQL; sau đó **BQT nối tiếp (bật/tắt)**. Khảo sát nêu cả Kế toán/thủ quỹ được phê duyệt — **không áp** (người đề nghị không tự duyệt) | SOURCE CLAIM · S01 B9b → PROPOSAL; USER DECISION D-018 |
| BR-505 | Kỳ đã **khóa** (sau khi báo cáo tài chính kỳ chốt): điều chỉnh ghi vào **kỳ hiện tại** như dòng điều chỉnh, ghi rõ kỳ gốc; không mở lại kỳ cũ | PROPOSAL (ASSUMPTION — chưa có quy tắc khóa kỳ trong nguồn) |
| BR-506 | Mọi điều chỉnh có thông báo thay thế/giải thích gửi cư dân; hiển thị liên kết với bản cũ | PROPOSAL |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-501 | Đã thu tiền theo thông báo sai | Giữ giao dịch; điều chỉnh bù/hoàn trong kỳ sau; Dư có hoặc nợ thêm |
| EX-502 | Điều chỉnh làm công nợ âm | Chuyển thành Dư có (BR-403) |
| EX-503 | Điều chỉnh liên quan nhiều căn (sai biểu giá) | Điều chỉnh hàng loạt có một lý do chung, mỗi căn một dòng |
| EX-504 | BQT không phản hồi | Cảnh báo quá hạn duyệt; không tự duyệt thay |

---

## 6. P-15 — Đăng ký và ngừng xe/thẻ (V1)

Thẻ = thẻ xe + thẻ cư dân, **mức bản ghi** (cấp/khóa/mất); không đọc/ghi thẻ vật lý, không ANPR, không barrier (D-017).

| Mục | Nội dung |
|---|---|
| Mục tiêu | Biết căn nào có xe/thẻ gì, còn hiệu lực không, làm đầu vào tính phí xe |
| Actor | A-01…A-03 (đăng ký), A-05 (duyệt), A-04, A-09 Bảo vệ (tra cứu) |
| Trigger | Cư dân đăng ký/ngừng xe, mất/khôi phục thẻ; kết thúc quan hệ cư trú |
| Input | Loại xe, biển số, chủ xe, căn hộ, ngày hiệu lực; yêu cầu cấp/khóa/mất thẻ |
| Output | Bản ghi xe/thẻ (ST-06); số xe theo loại cho P-03 |

```mermaid
flowchart TD
  S(["Cư dân gửi đăng ký xe/thẻ"]) --> A{"Quan hệ cư trú hiệu lực?"}
  A -- "Không" --> A1["Từ chối (EX-601)"]
  A -- "Có" --> B["A-05 kiểm tra: loại xe, biển số, giới hạn số xe/căn"]
  B --> C{"Hợp lệ?"}
  C -- "Không" --> C1["Từ chối kèm lý do"]
  C -- "Có" --> D["Duyệt, xe/thẻ trạng thái Hiệu lực<br/>từ ngày hiệu lực"]
  D --> E["Tính vào phí gửi xe kỳ phát hành tiếp theo"]
  E --> F(["Theo dõi: ngừng / mất thẻ / khóa / hết hiệu lực"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-601 | Xe/thẻ gắn với **căn hộ và chủ xe thuộc quan hệ cư trú đang hiệu lực** | PROPOSAL · USER DECISION D-017 |
| BR-602 | Hồ sơ xe: loại xe, biển số, căn hộ, chủ xe, ngày hiệu lực/kết thúc; **biển số là PII** | PROPOSAL · BA-08; A09 |
| BR-603 | Duyệt: Hành chính/CSKH hoặc Trưởng/phó BQL. Người đăng ký không tự duyệt | PROPOSAL (ASSUMPTION — quy trình thật chưa có) |
| BR-604 | Thẻ: trạng thái **Cấp / Khóa / Mất / Hết hiệu lực**; chỉ ghi nhận, không điều khiển thiết bị | USER DECISION · D-017 |
| BR-605 | Số xe theo loại đang hiệu lực tại **ngày chốt kỳ** là đầu vào tính phí xe (BR-303); thay đổi giữa kỳ áp dụng từ kỳ sau (giữ chỗ) | PROPOSAL; ASSUMPTION |
| BR-606 | Giới hạn số xe mỗi căn / chỗ đỗ: **không giới hạn cứng**, cấu hình sau (có cảnh báo) | ASSUMPTION · boundary §5.5, §11 |
| BR-607 | Khi quan hệ cư trú kết thúc, xe/thẻ liên quan **tự chuyển Hết hiệu lực** (BR-106) | USER DECISION · D-026 |
| BR-608 | Bảo vệ chỉ **tra cứu** xe/thẻ; không sửa | PROPOSAL |
| BR-609 | Thẻ mất → khóa ngay; cấp lại là bản ghi mới liên kết bản cũ; lệ phí cấp lại (nếu có) ghi khoản thủ công qua L3/L5 | PROPOSAL |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-601 | Xe đăng ký bởi người không còn quan hệ hiệu lực | Từ chối |
| EX-602 | Biển số trùng ở căn khác | Cảnh báo trùng; A-05 giải quyết (có thể chuyển nhượng xe) |
| EX-603 | Khách ở dài ngày đăng ký xe | Ngoài phạm vi (xử lý như khách Q2 hoặc quan hệ "ở cùng") — chờ Q08 |
| EX-604 | Xe thuê bao ngoài cư dân (ví dụ khối thương mại) | Ngoài phạm vi phiên bản đầu |

---

## 7. Vòng đời trạng thái (state) của đối tượng — 003a

Chưa là ERD; chỉ định nghĩa trạng thái và chuyển đổi nghiệp vụ.

### ST-01 Quan hệ cư trú

```mermaid
stateDiagram-v2
  [*] --> ChoDuyet: tạo
  ChoDuyet --> HieuLuc: duyệt
  ChoDuyet --> BiTuChoi: từ chối
  HieuLuc --> KetThuc: ghi ngày kết thúc
  KetThuc --> [*]
  BiTuChoi --> [*]
```

### ST-02 Chỉ số nước kỳ

```mermaid
stateDiagram-v2
  [*] --> DaNhap: nhập số + ảnh
  [*] --> ThieuChiSo: chốt kỳ, không có số đọc
  DaNhap --> CanKiemTra: cờ bất thường
  DaNhap --> DaKiem: kiểm đạt
  CanKiemTra --> DaKiem: xác nhận
  CanKiemTra --> DaNhap: nhập lại
  ThieuChiSo --> DaNhap: bổ sung số đọc
  DaKiem --> DaKhoa: khóa kỳ
  DaKhoa --> [*]
```

*Cập nhật 19/10/2026 (USER DECISION, F-01):* thêm trạng thái **Thiếu chỉ số** (FR-MTR-06, BR-206). Số giảm không lý do bị chặn khi nhập nên không có trạng thái riêng.

### ST-03 Thông báo phí

```mermaid
stateDiagram-v2
  [*] --> DuThao
  DuThao --> ChoDuyetBQL: gửi duyệt
  ChoDuyetBQL --> DuThao: không đạt
  ChoDuyetBQL --> ChoDuyetBQT: BQL đồng ý, bước BQT bật
  ChoDuyetBQL --> DaPhatHanh: BQL đồng ý, bước BQT tắt
  ChoDuyetBQT --> DuThao: BQT từ chối
  ChoDuyetBQT --> DaPhatHanh: BQT đồng ý
  DaPhatHanh --> DaThayThe: hủy + phát hành thay thế (chưa có thu)
  DaPhatHanh --> DaThanhToanDu: thu đủ
  DaThanhToanDu --> [*]
  DaThayThe --> [*]
```

### ST-04 Giao dịch thu

```mermaid
stateDiagram-v2
  [*] --> ChuaDinhDanh: không xác định căn/khoản
  [*] --> DaGhi: xác định được
  ChuaDinhDanh --> DaGhi: có bằng chứng, gán
  DaGhi --> DaDao: đảo (kèm lý do, duyệt)
  DaDao --> [*]
```

### ST-05 Điều chỉnh

```mermaid
stateDiagram-v2
  [*] --> DeNghi
  DeNghi --> ChoDuyetBQL: gửi duyệt
  ChoDuyetBQL --> DaDuyet: BQL đồng ý, bước BQT tắt
  ChoDuyetBQL --> ChoDuyetBQT: BQL đồng ý, bước BQT bật
  ChoDuyetBQL --> TuChoi
  ChoDuyetBQT --> DaDuyet: BQT đồng ý
  ChoDuyetBQT --> TuChoi: BQT từ chối
  DaDuyet --> DaThucHien
  DaThucHien --> [*]
  TuChoi --> [*]
```

*Cập nhật 19/10/2026 (USER DECISION, F-07):* tách \"Chờ duyệt\" thành Chờ duyệt BQL / Chờ duyệt BQT, nhất quán với ST-03 và FR-PAY-13.

### ST-06 Xe/thẻ

```mermaid
stateDiagram-v2
  [*] --> ChoDuyet
  ChoDuyet --> HieuLuc: duyệt
  ChoDuyet --> BiTuChoi
  HieuLuc --> Khoa: khóa
  Khoa --> HieuLuc: mở khóa
  HieuLuc --> Mat: báo mất
  HieuLuc --> HetHieuLuc: ngừng / quan hệ cư trú kết thúc
  Khoa --> HetHieuLuc
  Mat --> [*]
  HetHieuLuc --> [*]
  BiTuChoi --> [*]
```

---

## 8. Truy vết nhanh

| Quy trình | Khả năng (proposal) | Actor chính | Nguồn chính |
|---|---|---|---|
| P-01 | L1, L2 | A-05, A-04 | S01 A1–A8; S02 L40, L52; D-026 |
| P-02 | L4 (→ A3) | A-08 | S01 B3–B4; proposal L4; D-020 |
| P-03 | L3 | A-06, A-04, A-13 | S01 B1–B5; D-014, D-018, D-025 |
| P-04 | L5 | A-07, A-06 | S01 B6–B8, B10; proposal L5 |
| P-05 | L3/L5 | A-06, A-04, A-13 | S01 B9; C05; D-018 |
| P-15 | V1 | A-05 | D-017; S01 A2, B2b |

## 9. Mục mở phát sinh ở 003a (không tự trả lời)

| ID | Câu hỏi | Mặc định đang dùng | Liên quan |
|---|---|---|---|
| O-01 | Khóa kỳ tài chính xảy ra khi nào và ai khóa? (BR-505) | Khóa sau khi Trưởng/phó BQL xác nhận báo cáo kỳ | Q04, C05 |
| O-02 | Đồng sở hữu: cho phép nhiều chủ cùng lúc? (EX-102) | Cho phép, có ghi chú | Q05 |
| O-03 | Ghi nhầm căn sau khóa kỳ: ai được duyệt? (EX-405) | Kế toán + Trưởng/phó BQL, thêm BQT nếu bật | Q04, B8d |
| O-04 | Căn trống tính phí quản lý? (BR-304) | Có | Q03 |
| O-05 | Đơn giá nước bậc giá hay một giá? Có VAT? (BR-304, BR-306) | Cấu hình; chưa có giá trị | Q03 |
| O-06 | Phần dư tự bù kỳ sau hay chỉ khi có đề nghị? (BR-403) | Tự bù | Q04 |
| O-07 | Người ghi/kiểm tra/duyệt có đủ nhân sự để tách? (BR-203, BR-308, BR-407) | Tách khi có thể; cấu hình bỏ tách trong demo nhóm nhỏ | S02 L24–78 (mỗi vị trí 1 người) |
| O-08 | Quy tắc chia kỳ khi chuyển nhà giữa kỳ (EX-205) | Chốt chỉ số tại ngày chuyển | Q03 |
| O-09 | Xe thuê bao, khách ở dài ngày, khối thương mại: có trong phạm vi không? | Ngoài | Q08 |
| O-10 | Khảo sát chọn nhiều đáp án (B8a, B8b, B1) có thể thuộc nhiều dự án — mỗi mặc định ở BR-401/403 chỉ là một lựa chọn | Đã chọn một và ghi rõ | A01 |

## 10. Checkpoint 003a

- *Đã xong:* 6 quy trình (P-01…P-05, P-15), 56 BR, 34 EX (riêng 003a; tổng sau 003b: xem Phần 003b), 6 vòng đời trạng thái, 10 mục mở; 12 sơ đồ Mermaid đã render không lỗi (mermaid 10.9.1).
- *Quyết định mới:* không có USER DECISION mới. Các BR là SOURCE CLAIM hoặc PROPOSAL/ASSUMPTION có nhãn; một số BR **chọn một đáp án trong nhiều đáp án khảo sát** (BR-401, BR-403) — cần người dùng xác nhận.
- *Chờ:* xác nhận BR-105, BR-401, BR-403, BR-504, BR-505; O-01…O-10.
- *Cập nhật 18/10/2026:* người dùng xác nhận các mục trên; 003b đã làm (xem Phần 003b).

---

# PHẦN 003b — Quy trình vận hành (P-06…P-14, P-16)

Quy ước như §0. Mã BR: P-06 = BR-70x (kể cả BR-709b/c) · P-07 = BR-71x · P-08 = BR-72x · P-09 = BR-73x · P-10 = BR-74x · P-11 = BR-75x · P-12 = BR-76x · P-13 = BR-77x · P-14 = BR-78x · P-16 = BR-79x. Trạng thái: ST-07…ST-12.
**Lưu ý nguồn (FACT về nguồn):** khảo sát S01 Phần C **chỉ có tiêu đề, không có trả lời** → mọi quy trình phản ánh/sửa chữa dựa vào S02 (quy trình tham khảo chưa rõ hiệu lực) và benchmark; quy trình khách/shipper/chuyển đồ/thi công và tiện ích **chưa có khảo sát xác nhận** (Q08). Tất cả là **PROPOSAL** trừ chỗ ghi nguồn.
Mặc định đã chấp nhận dùng ở phần này: BA-11 (bảo vệ có tài khoản trong demo), BA-12 (QR kiểm soát chiều vào; chiều ra chỉ ghi nhận), BA-13 (nhà thầu không có tài khoản, BQL cập nhật hộ), D-025 (tiện ích không tính phí), D-026 (§14).

---

## 11. P-06 — Phản ánh và sửa chữa (L6; A1 gợi ý)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Mỗi phản ánh được tiếp nhận, phân loại, giao người xử lý, nghiệm thu và đóng; không bỏ sót, không để quá hạn |
| Actor | A-01…A-03 (gửi), A-05 CSKH/lễ tân (tiếp nhận), A-10 Điều phối viên, A-08 Kỹ thuật, A-04; X-02 CĐT/đội thi công, X-04 nhà thầu (BQL cập nhật hộ — BA-13) |
| Trigger | Cư dân gửi phản ánh (ứng dụng) hoặc báo qua điện thoại/trực tiếp (A-05 nhập hộ) |
| Input | Mô tả, loại (khu vực riêng/chung), căn/vị trí, ảnh, mức khẩn người gửi chọn |
| Output | Ticket (ST-07) + work order (ST-08), ảnh trước/sau, xác nhận cư dân, báo cáo tổng hợp |

```mermaid
flowchart TD
  S(["Cư dân gửi phản ánh"]) --> A{"Khẩn cấp?"}
  A -- "Có" --> X(["Chuyển P-07 ngay, không chờ phân loại AI"])
  A -- "Không" --> B["A-05 tiếp nhận, kiểm tra thiếu thông tin"]
  B --> C["A1 gợi ý nhóm và mức ưu tiên<br/>(nếu bật; chỉ là gợi ý)"]
  C --> D["A-10 xác nhận hoặc sửa phân loại"]
  D --> E{"Phạm vi xử lý?"}
  E -- "Điện nước cơ bản, nội bộ" --> F["Giao kỹ thuật, mục tiêu trong ngày"]
  E -- "Bảo hành CĐT / nhà thầu" --> G["BQL chuyển đội thi công,<br/>ghi thời gian dự kiến hoàn tất"]
  E -- "Không thuộc BQL (sửa riêng)" --> H["Trả lời hướng dẫn, đóng với lý do"]
  F --> I["Tạo work order, giao A-08"]
  G --> I
  I --> J["Xử lý, cập nhật trạng thái, ảnh trước/sau"]
  J --> K["BQL kiểm tra sơ bộ"]
  K --> L{"Cư dân xác nhận hoàn tất?"}
  L -- "Có" --> M["Đóng ticket"]
  L -- "Không đạt" --> N["Mở lại, ghi lý do"] --> I
  L -- "Không phản hồi trong hạn" --> O["Tự đóng có ghi chú<br/>(EX-703)"]
  M --> P(["Tổng hợp báo cáo"])
  O --> P
  H --> P
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-701 | Cư dân điền yêu cầu sửa chữa (tương đương "Phiếu Yêu Cầu Sửa Chữa" giấy); mỗi ticket có người gửi, căn/vị trí, mô tả, ảnh | SOURCE CLAIM · S02 L319 |
| BR-702 | Phân loại theo phạm vi: (a) điện/nước cơ bản trong căn → kỹ thuật BQL, **giải quyết trong ngày**; (b) bảo hành/liên quan CĐT → chuyển đội thi công, xác nhận thời gian hoàn tất; (c) khu vực công cộng → BQL xử lý nhanh nhất, không để ảnh hưởng tiện ích; (d) sửa chữa riêng không thuộc BQL → hướng dẫn và đóng | SOURCE CLAIM · S02 L323–325, L337, L169 (hỗ trợ sửa nhỏ); R09; chưa xác nhận hiện hành |
| BR-703 | Chi phí/miễn phí theo ca **không tự quyết bởi hệ thống**: chỉ ghi nhận "phạm vi xử lý"; có phí thì ghi như khoản thủ công qua L3 | SOURCE CLAIM · [S05] L58–59 (đề xuất phân định); D-025 (nguyên tắc thủ công) |
| BR-704 | Sửa xong: **chữ ký/xác nhận của cư dân** và **ảnh trước/sau** làm bằng chứng đối chiếu (đặc biệt với đội thi công CĐT) | SOURCE CLAIM · S02 L325 |
| BR-705 | BQL kiểm tra tổng quát sơ bộ và xác nhận trước khi bàn giao lại cho cư dân | SOURCE CLAIM · S02 L335 |
| BR-706 | Vòng đời: Mới → Đã tiếp nhận → Đã phân công → Đang xử lý → Chờ xác nhận → Đóng; có **Mở lại** khi cư dân không đạt. Mở lại: trong hạn cấu hình (giữ chỗ: 7 ngày) | PROPOSAL · proposal L6; [S05] L59–62; mở lại chỉ ADDA ghi rõ (proposal §2) |
| BR-707 | Mỗi ticket có **hạn xử lý theo mức ưu tiên** (cấu hình, giữ chỗ: khẩn ngay, cao trong ngày, thường 3 ngày làm việc); quá hạn → cảnh báo A-10/A-04. SLA 7/15 ngày trong nghiên cứu **không áp** cho ticket kỹ thuật | PROPOSAL; C09 |
| BR-708 | A1: gợi ý nhóm/ưu tiên kèm **độ tin cậy**; điều phối viên quyết định cuối; lưu cả gợi ý và quyết định người; có baseline từ khóa | PROPOSAL · proposal A1, §5.4 |
| BR-709 | Báo cáo hàng tuần/tháng gồm số ticket theo nhóm, thời gian xử lý, quá hạn, lỗi bảo hành còn tồn đọng (gửi CĐT do BQL thực hiện ngoài hệ thống) | SOURCE CLAIM · S02 L327 → PROPOSAL xuất báo cáo |
| BR-710 | Nhà thầu/đội thi công **không có tài khoản**; BQL cập nhật trạng thái hộ và đính kèm biên bản/ảnh | USER DECISION · BA-13 |
| BR-709b | Nhiều ticket cùng một sự cố (ví dụ mất nước một tầng): cho phép **gắn vào một ticket gốc**; đóng ticket gốc đóng các ticket con kèm thông báo | PROPOSAL · [S05] L59–62 (chưa xác nhận) |
| BR-709c | Người gửi chỉ xem ticket của căn mình theo quan hệ cư trú hiệu lực (L2) | PROPOSAL · BR-103 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-701 | Phản ánh gửi ngoài giờ | Ghi nhận; ca khẩn theo P-07; còn lại xử lý đầu ca. Điện thoại trực 24/24 là kênh ngoài hệ thống (S02 L89–91) |
| EX-702 | Nhà thầu chờ vật tư, quá hạn | Trạng thái "Chờ vật tư" có ngày dự kiến; không tính quá hạn khi có lý do được duyệt |
| EX-703 | Cư dân không xác nhận | Sau hạn cấu hình (giữ chỗ: 3 ngày) tự đóng với ghi chú "chưa có phản hồi", có thể mở lại |
| EX-704 | Phản ánh trùng | Gắn vào ticket gốc (BR-709b) |
| EX-705 | Phản ánh giả/spam | Đóng với lý do, ghi người gửi |
| EX-706 | Người gửi chuyển nhà khi ticket đang mở | Ticket giữ liên kết căn hộ; người nhận mới theo quan hệ hiệu lực |
| EX-707 | Ticket có thông tin riêng tư (ảnh có người) | Hạn chế xem theo vai trò; PII |

---

## 12. P-07 — Sự cố khẩn cấp (L6, L8; thang máy, mất điện, nước)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Xử lý ngay các sự cố ảnh hưởng an toàn, ghi nhận diễn biến, thông báo cư dân; **không phụ thuộc AI** |
| Actor | A-09 Bảo vệ, A-08 Kỹ thuật, A-05, A-04; X-04 đơn vị thang máy/nhà cung cấp |
| Trigger | Báo khẩn của cư dân, bảo vệ phát hiện, cảnh báo thiết bị (mô phỏng) |
| Input | Loại sự cố, vị trí, có người bị ảnh hưởng hay không |
| Output | Bản ghi sự cố, nhật ký diễn biến, thông báo cư dân, báo cáo BQL |

```mermaid
flowchart TD
  S(["Báo sự cố khẩn"]) --> A["Ghi nhận sự cố, báo kỹ thuật + bảo vệ + BQL"]
  A --> B{"Loại?"}
  B -- "Thang máy" --> C{"Có người mắc kẹt?"}
  C -- "Có" --> D["Liên lạc, trấn an, gọi đơn vị thang máy,<br/>giải thoát theo hướng dẫn nhà cung cấp"]
  C -- "Không" --> E["Kỹ thuật khắc phục;<br/>vượt khả năng thì gọi đơn vị bảo trì"]
  B -- "Mất điện" --> F["Kiểm tra thang máy, nguyên nhân,<br/>vận hành máy phát"]
  B -- "Khác (nước, an ninh, cháy)" --> G["Xử lý theo quy trình hiện có ngoài hệ thống,<br/>hệ thống ghi nhật ký"]
  D --> H["Thông báo cư dân L8, cập nhật diễn biến"]
  E --> H
  F --> H
  G --> H
  H --> I["Khắc phục xong, xác nhận phục hồi"]
  I --> J["Ghi diễn biến đầy đủ, báo cáo BQL"]
  J --> K(["Kết thúc, có thể mở ticket sửa chữa P-06"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-711 | Ca khẩn đi luồng riêng, **không chờ phân loại AI**; mọi ca khẩn có người phụ trách ngay khi tạo | PROPOSAL · proposal A1; S02 L153, L159 |
| BR-712 | Sự cố thang máy: kiểm tra có người mắc kẹt trước; có người → liên lạc, trấn an, gọi công ty thang máy, giải thoát **theo tài liệu hướng dẫn của nhà cung cấp**; giám sát bên bảo trì và ghi biên bản | SOURCE CLAIM · S02 L183–185 |
| BR-713 | Mất điện: kiểm tra thang máy, thông báo cư dân, tìm nguyên nhân, vận hành máy phát, thông báo hiện trạng **thường xuyên**, ghi toàn bộ diễn biến | SOURCE CLAIM · S02 L189–199 |
| BR-714 | Khi xử lý sự cố phải treo biển cảnh báo; hệ thống ghi nhận "đã cảnh báo tại hiện trường" như một bước | SOURCE CLAIM · S02 L177 |
| BR-715 | Kênh khẩn **chính** là điện thoại trực hiện có, ngoài hệ thống; ứng dụng chỉ ghi nhận và thông báo bổ sung. Hệ thống **không bảo đảm mọi cư dân nhận cảnh báo** (không có app/không nhận được) | USER DECISION · §14.2; SOURCE CLAIM S02 L89–91; boundary §2 |
| BR-716 | Kết thúc sự cố cần **người xác nhận phục hồi**; không coi "không còn cảnh báo" là đã phục hồi | PROPOSAL · [S13] §4.4 |
| BR-717 | Xử lý chính (ví dụ PCCC, cứu hộ) là quy trình ngoài hệ thống; hệ thống chỉ ghi nhật ký và hỗ trợ thông báo | ASSUMPTION |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-711 | Mất mạng/hệ thống không dùng được | Ghi sổ giấy, nhập bù sau, đánh dấu "nhập bù" |
| EX-712 | Báo khẩn nhưng không phải khẩn | Hạ mức, ghi nhận, tiếp P-06 |
| EX-713 | Cảnh báo giả lập IoT trùng/đến muộn | Gom theo định danh sự kiện; chưa chứng minh trên thiết bị thật (D-012) |

---

## 13. P-08 — Bảo trì định kỳ và checklist QR (L7, Q1)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Thiết bị chung được kiểm tra/bảo trì đúng lịch, có bằng chứng, có xác nhận |
| Actor | A-08 Kỹ thuật, A-04 (xác nhận), A-13 BQT (duyệt kế hoạch — D-018), X-04 nhà thầu bảo trì (BQL cập nhật hộ) |
| Trigger | Đến hạn công việc theo lịch; sự cố phát sinh; bàn giao ca |
| Input | Danh mục tài sản/thiết bị chung, lịch/chu kỳ, checklist theo thiết bị, QR dán tại thiết bị |
| Output | Công việc bảo trì (ST-09), kết quả checklist + ảnh, nhật ký, báo cáo |

```mermaid
flowchart TD
  S(["Lập kế hoạch bảo trì"]) --> A["A-08 / A-04 lập danh mục và lịch"]
  A --> B{"Bước BQT bật?"}
  B -- "Có" --> C["A-13 duyệt kế hoạch"]
  C --> D{"Đồng ý?"}
  D -- "Không" --> A
  D -- "Có" --> E
  B -- "Không" --> E["Kế hoạch có hiệu lực"]
  E --> F["Đến hạn: hệ thống sinh công việc, giao A-08 theo ca"]
  F --> G["A-08 quét QR tại thiết bị"]
  G --> H{"Máy chủ: đúng người được giao,<br/>đúng thiết bị, đúng ca?"}
  H -- "Không" --> H1["Từ chối, ghi nhật ký (EX-721)"]
  H -- "Có" --> I["Mở đúng checklist của thiết bị"]
  I --> J["Điền kết quả, chụp ảnh bắt buộc"]
  J --> K{"Phát hiện lỗi?"}
  K -- "Có" --> K1["Tạo ticket P-06 liên kết"] --> L
  K -- "Không" --> L["Nộp, A-04 xác nhận"]
  L --> M(["Đóng công việc, cập nhật lịch kế tiếp"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-721 | Kiểm tra định kỳ các hệ thống kỹ thuật **ghi nhận bằng văn bản và có xác nhận của BQL**; kỹ thuật ghi toàn bộ sự cố và báo cáo BQL | SOURCE CLAIM · S02 L173–175 ← R10 |
| BR-722 | Phân biệt **công việc theo lịch**, **sự cố phát sinh**, **bàn giao ca**; sổ nhật trình ghi chi tiết | SOURCE CLAIM · S02 L141 |
| BR-723 | Chu kỳ, checklist, thông số kỹ thuật là **cấu hình** áp dụng sau khi đối chiếu hướng dẫn nhà cung cấp và quy trình hiện hành; **không gắn cứng** từ S02 | SOURCE CLAIM · R10; boundary §7 |
| BR-724 | Mỗi thiết bị có QR; quét QR **chỉ mở điều kiện** cho đúng checklist của đúng thiết bị đang được giao; máy chủ kiểm tra người quét, thiết bị, ca. QR **không chứng minh có mặt** | PROPOSAL · proposal Q1, §3.2B; C11 |
| BR-725 | Checklist có **ảnh bắt buộc** cho các mục chọn; công việc không nộp nếu thiếu ảnh | PROPOSAL · SaLink (proposal §2) |
| BR-726 | Kế hoạch bảo trì **BQT duyệt (bật/tắt)** sau BQL; thay đổi lịch/chu kỳ ghi nhật ký | USER DECISION · D-018 |
| BR-727 | Công việc quá hạn → cảnh báo A-04; báo cáo tỷ lệ quá hạn | PROPOSAL · proposal L9 |
| BR-728 | Nhà thầu bảo trì: kết quả nhập bởi BQL kèm biên bản/ảnh; kỹ thuật giám sát và ghi biên bản làm việc | SOURCE CLAIM · S02 L145, L183; USER DECISION BA-13 |
| BR-729 | Thống kê % thất thoát điện/nước hàng tháng (đồng hồ tổng so tổng nhánh) nằm ở P-13; điện giới hạn theo D-014/D-020 | SOURCE CLAIM · S02 L165 → PROPOSAL |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-721 | Người quét không được giao / sai ca / sai thiết bị | Từ chối; ghi nhật ký; cảnh báo |
| EX-722 | QR hỏng/mờ/bị gỡ | Nhập mã thiết bị tay + ảnh; A-04 xác nhận ngoại lệ |
| EX-723 | Mất mạng tại hiện trường | Điền checklist offline, đồng bộ sau (ASSUMPTION — quyết ở thiết kế); đánh dấu "nhập bù" |
| EX-724 | Thiết bị đang sửa/ngừng | Công việc "Tạm hoãn" có lý do và ngày dự kiến |
| EX-725 | Quét QR rồi nộp checklist không có mặt thật | Giảm rủi ro bằng ảnh bắt buộc + xác nhận BQL; **chấp nhận còn rủi ro** (nêu trong luận văn) |

---

## 14. P-09 — Thông báo theo phạm vi (L8)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Thông tin đến đúng người, đúng phạm vi, biết trạng thái gửi/đọc |
| Actor | A-05, A-04 (soạn/duyệt), cư dân (nhận); kênh ngoài mô phỏng (E-02) |
| Trigger | Thông báo chung, quy định mới, sự cố, thông báo phí, nhắc nợ, tin tiện ích |
| Output | Thông báo + trạng thái từng người nhận (Đã tạo, Đã gửi, Đã nhận, Đã đọc) |

```mermaid
flowchart TD
  S(["Cần thông báo"]) --> A["A-05 soạn nội dung, chọn phạm vi:<br/>toàn dự án / tòa / tầng / căn"]
  A --> B{"Loại?"}
  B -- "Thông báo phí / nhắc nợ" --> C["Chỉ người liên quan, kênh kiểm soát"]
  B -- "Thông báo chung / quy định" --> D["A-04 duyệt"]
  B -- "Khẩn" --> E["Phát ngay theo P-07"]
  C --> F["Phát hành"]
  D --> F
  E --> F
  F --> G["Trong ứng dụng + một kênh ngoài mô phỏng"]
  G --> H["Ghi trạng thái gửi / nhận / đọc"]
  H --> I{"Chưa đọc sau hạn?"}
  I -- "Có" --> J["Nhắc lại, danh sách chưa đọc cho A-05"]
  I -- "Không" --> K(["Kết thúc"])
  J --> K
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-731 | Phạm vi nhắm: toàn dự án, theo tòa, tầng, căn (2 tòa trong demo); người nhận xác định theo quan hệ cư trú hiệu lực | PROPOSAL · proposal L8; D-023 |
| BR-732 | **Phát hành, gửi, nhận, đọc là các sự kiện khác nhau**; lưu từng trạng thái; "đã gửi" không bằng "đã đọc" | SOURCE CLAIM · [S08] §7; [S09] §2.6; proposal §5.5 |
| BR-733 | Thông tin nợ/PII **không gửi qua kênh không kiểm soát**; chỉ gửi đến người có quan hệ hiệu lực | PROPOSAL · proposal §5.5; D-022 |
| BR-734 | Kênh: **thông báo trong ứng dụng** + **một kênh ngoài mô phỏng**; không bảo đảm mọi cư dân nhận được; cư dân không có ứng dụng được **thông báo giấy tại sảnh** (ngoài hệ thống, BQL ghi nhận đã dán) | USER DECISION · §14.2; SOURCE CLAIM S02 L46–48 |
| BR-735 | Thông báo chung/quy định do Hành chính soạn, Trưởng/phó BQL duyệt; thông báo phí theo P-03; quảng cáo/tin không được CĐT hoặc công ty đồng ý bị từ chối | SOURCE CLAIM · S02 L47–49 → PROPOSAL |
| BR-736 | Thông báo có thể kèm tệp; có hiệu lực/hết hạn; bảng tin lưu lịch sử | PROPOSAL · [S08] §7 |
| BR-737 | Nhắc nợ theo lịch cấu hình (BR-408); không tự cắt dịch vụ | SOURCE CLAIM S01 B10b; C06 |
| BR-738 | Thông báo khẩn không bị chặn bởi giờ im lặng | PROPOSAL |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-731 | Cư dân không có app / không đọc | Danh sách chưa đọc; thông báo giấy; điện thoại |
| EX-732 | Gửi nhầm phạm vi | Thu hồi/đính chính, ghi nhật ký; thông báo đính chính |
| EX-733 | Kênh ngoài lỗi | Trạng thái "Gửi lỗi", thử lại, không báo "đã gửi" |
| EX-734 | Người nhận đổi giữa chừng (chuyển nhà) | Theo quan hệ hiệu lực tại thời điểm gửi; ghi lịch sử |

---

## 15. P-10 — Khách, shipper, chuyển đồ, thi công vào ra (Q2, Q3)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Cho vào đúng người, đúng hạn, đúng cổng; thu hồi được; có nhật ký |
| Actor | A-01…A-03 (tạo QR khách/shipper), A-05/A-04 (duyệt chuyển đồ, thi công), A-09 Bảo vệ (quét tại chốt, giả lập), X-01 người mang QR |
| Trigger | Cư dân đăng ký khách; yêu cầu chuyển đồ/thi công; shipper giao hàng |
| Input | Loại, căn đích, thời hạn, số lượt, cổng, người/biển số (nếu cần) |
| Output | Mã QR/phiếu cho phép (ST-10), nhật ký lượt vào, ghi nhận lượt ra |

```mermaid
flowchart TD
  S(["Cần cho người vào"]) --> A{"Loại?"}
  A -- "Khách / shipper" --> B["Cư dân tạo QR: hạn ngắn, số lượt, cổng"]
  A -- "Chuyển đồ / thi công" --> C["Cư dân gửi yêu cầu → BQL duyệt"]
  C --> D{"Duyệt?"}
  D -- "Không" --> D1["Từ chối kèm lý do"]
  D -- "Có" --> E["Cấp QR theo ngày/ca, phạm vi cổng"]
  B --> F["Người mang QR xuất trình tại chốt"]
  E --> F
  F --> G["A-09 quét, máy chủ kiểm tra"]
  G --> H{"Hợp lệ?<br/>còn hạn, còn lượt, đúng cổng, chưa thu hồi"}
  H -- "Không" --> I["Từ chối, ghi nhật ký (EX-741)"]
  H -- "Có" --> J["Giảm lượt nguyên tử, cho vào, ghi nhật ký"]
  J --> K["Chiều ra chỉ ghi nhận, không khóa"]
  K --> L(["Hết hạn / hết lượt / thu hồi → QR vô hiệu"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-741 | QR là mã **ngẫu nhiên**, tra cứu phía máy chủ; có thời hạn, số lượt, phạm vi cổng, **thu hồi được**; cập nhật lượt bằng giao dịch nguyên tử | PROPOSAL · proposal Q2, §3.3 |
| BR-742 | **Kiểm soát chiều vào có số lượt; chiều ra chỉ ghi nhận**, không khóa | USER DECISION · BA-12 |
| BR-743 | Quyền được cấp **trên phần mềm** không đồng nghĩa barrier/thang máy đã nhận quyền (không có thiết bị thật) | SOURCE CLAIM · [S10] UC-03; [S11] L209–218; D-010 |
| BR-744 | **Khách:** cư dân tự tạo QR, hạn ngắn (giữ chỗ: 1 ngày), số lượt giới hạn (giữ chỗ: 2). **Shipper:** QR một lượt hoặc bảo vệ ghi nhận. **Chuyển đồ / thi công:** yêu cầu → BQL duyệt → QR theo ngày, thu hồi được | USER DECISION · §14.2 |
| BR-745 | Người tạo QR chịu trách nhiệm khách; số QR còn hiệu lực mỗi căn có giới hạn (giữ chỗ: 5) | PROPOSAL (ASSUMPTION) |
| BR-746 | Bảo vệ quét và **xác nhận tại chốt** (giả lập bằng trình duyệt/điện thoại); bảo vệ có thể từ chối dù QR hợp lệ (có lý do) | PROPOSAL · proposal Q3; BA-11 |
| BR-747 | Ảnh chụp QR vẫn dùng được trong thời hạn; giảm rủi ro bằng hạn ngắn, giới hạn lượt, thu hồi, chứng cứ phụ (ghi tên/biển số/ảnh nếu cần) | PROPOSAL · proposal §6 |
| BR-748 | Thu hồi QR: người tạo hoặc BQL; hiệu lực ngay | PROPOSAL |
| BR-749 | Dữ liệu khách (tên, biển số, ảnh) là PII; nhật ký lượt giữ theo cấu hình (giữ chỗ 12 tháng); không dùng camera/nhận diện | USER DECISION · §14.2; BA-08 |
| BR-749a | Thi công: phí/cọc thi công **không tính trong hệ thống** (ghi khoản thủ công qua L3/L5 nếu có); lịch thang hàng chưa rõ | ASSUMPTION · Q08; D-025 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-741 | QR hết hạn / hết lượt / đã thu hồi / sai cổng | Từ chối, ghi nhật ký; hướng dẫn liên hệ người tạo |
| EX-742 | Hai bảo vệ quét cùng QR cùng lúc (cùng lượt cuối) | Giao dịch nguyên tử: chỉ một thành công; bên kia nhận "đã dùng" |
| EX-743 | Mất mạng tại chốt | Bảo vệ ghi sổ giấy, nhập bù, đánh dấu "nhập bù"; không thể kiểm hạn lượt tại chỗ — giảm rủi ro bằng hạn ngắn |
| EX-744 | Chụp lại QR người khác | Hạn ngắn + giới hạn lượt + bảo vệ đối chiếu thông tin (tên/biển số) |
| EX-745 | Người cầm QR không phải khách đã đăng ký | Bảo vệ quyết định từ chối; thu hồi |
| EX-746 | Shipper lên căn không cho vào | Ghi nhận; quy trình giao hàng thực tế chưa rõ (Q08) |

---

## 16. P-11 — Phân loại phản ánh bằng AI (A1)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Gợi ý nhóm sự cố, mức ưu tiên, đội gợi ý cho điều phối viên; **không thay quyết định** |
| Actor | A-10 Điều phối viên (quyết định), A-05 |
| Trigger | Ticket mới (không khẩn) tại P-06 |
| Input | Văn bản phản ánh (tiếng Việt), loại, vị trí; **không gửi PII ra ngoài** (D-022) |
| Output | Gợi ý {nhóm, mức ưu tiên, đội} + độ tin cậy; quyết định cuối của người; nhật ký |

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-751 | A1 chỉ **gợi ý**; người quyết định cuối; lưu cả gợi ý, độ tin cậy, mô hình/phiên bản và quyết định người | PROPOSAL · proposal A1, §5.4 |
| BR-752 | **Baseline quy tắc từ khóa** luôn có sẵn; hệ thống chạy được khi AI tắt/lỗi | PROPOSAL · proposal A1, §4.3 |
| BR-753 | Ca khẩn **không đi qua AI**; nếu AI phát hiện từ khóa khẩn trong ticket thường → cảnh báo A-10, không tự nâng | PROPOSAL · proposal A1 |
| BR-754 | Không gửi dữ liệu cá nhân/ảnh sang dịch vụ AI bên ngoài; văn bản ẩn danh nếu cần | USER DECISION · D-022 |
| BR-755 | Đánh giá bằng macro-F1, recall ca khẩn, tỷ lệ người sửa gợi ý; dữ liệu tổng hợp/công khai/thật tách riêng; tách theo thời gian | PROPOSAL · proposal §4.3 |
| BR-756 | Thiếu độ tin cậy (dưới ngưỡng cấu hình) → không gợi ý, để người phân loại | PROPOSAL |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-751 | Phản ánh nhiều vấn đề trong một ticket | Gợi ý tách; người quyết định |
| EX-752 | Từ ngữ địa phương/viết tắt | Người phân loại; thu thập để cải thiện baseline |
| EX-753 | AI lỗi/không phản hồi | Dùng baseline từ khóa hoặc phân loại tay; không chặn ticket |

---

## 17. P-12 — Hỏi đáp nội quy/FAQ có trích dẫn (A2)

| Mục | Nội dung |
|---|---|
| Mục tiêu | Trả lời đúng nội quy hiện hành, có nguồn; từ chối khi thiếu căn cứ |
| Actor | A-01…A-03 (hỏi), A-05/A-12 (quản lý tài liệu), A-04 (duyệt tài liệu) |
| Trigger | Cư dân đặt câu hỏi |
| Output | Câu trả lời + trích dẫn, hoặc từ chối/chuyển người |

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-761 | Chỉ truy xuất từ **tài liệu đã được BQL duyệt, có ngày hiệu lực**; kiểm tra quyền xem trước khi truy xuất | PROPOSAL · proposal A2 |
| BR-762 | Trả lời **kèm nguồn** (tài liệu, mục); **từ chối khi thiếu căn cứ**, chuyển BQL | PROPOSAL · proposal A2 |
| BR-763 | **Không trả lời về dữ liệu cá nhân/công nợ của căn khác**; câu hỏi về căn mình chỉ đáp theo quan hệ hiệu lực, hoặc chuyển sang tra cứu thường | PROPOSAL · proposal §4.3 (không rò dữ liệu căn khác) |
| BR-764 | Tài liệu có **chủ sở hữu nội dung** (A-05), ngày hiệu lực, trạng thái Duyệt/Hết hiệu lực; tài liệu hết hiệu lực không dùng | ASSUMPTION · boundary G-10 |
| BR-765 | Không tư vấn pháp lý; câu hỏi pháp lý → từ chối kèm lời dẫn BQL | PROPOSAL · boundary §5.3 |
| BR-766 | Đánh giá: Recall@K, MRR, tỷ lệ trả lời đúng nguồn, từ chối đúng, không rò dữ liệu; baseline tìm kiếm từ khóa | PROPOSAL · proposal §4.3 |
| BR-767 | Không gửi PII ra dịch vụ ngoài; nội dung FAQ là tài liệu công khai nội bộ | USER DECISION · D-022 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-761 | Hai tài liệu mâu thuẫn | Ưu tiên bản mới nhất còn hiệu lực; nếu không phân định → từ chối, chuyển người |
| EX-762 | Câu hỏi ngoài phạm vi | Từ chối đúng; không bịa |
| EX-763 | Tài liệu cập nhật sau khi trả lời | Ghi phiên bản tài liệu trong câu trả lời |

---

## 18. P-13 — Phát hiện bất thường chỉ số nước (A3)

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-771 | A3 chạy **chỉ trên chỉ số nước** (+ đối chiếu tổng/nhánh nếu có); điện sinh hoạt ngoài | USER DECISION · D-020 |
| BR-772 | Hai lớp: (a) **quy tắc cứng**: số giảm, bằng 0 kéo dài, nhảy vượt ngưỡng cấu hình; (b) **thống kê** trên chuỗi theo căn (trung bình trượt/z-score); thiếu lịch sử → **không tính** | PROPOSAL · proposal A3 |
| BR-773 | Kết quả là cờ **"cần kiểm tra"**, không gọi là rò rỉ đã xác nhận; kỹ thuật xác minh và đóng cờ có kết luận (đúng/sai/không rõ) | PROPOSAL · proposal A3; C11 |
| BR-774 | Đối chiếu đồng hồ tổng với tổng nhánh: chênh quá ngưỡng (cấu hình) → cờ cấp tòa; báo cáo % thất thoát hằng tháng | SOURCE CLAIM · S02 L165 → PROPOSAL |
| BR-775 | Ngưỡng/z-score là cấu hình; không dùng "tăng >200%" như số cố định từ báo cáo AI (chỉ là baseline thử) | PROPOSAL · proposal §4.3; C11 |
| BR-776 | Đánh giá: precision/recall trên sự cố gán nhãn (dữ liệu tổng hợp là chính — §13), số cảnh báo giả mỗi căn mỗi kỳ, so baseline ngưỡng cố định | PROPOSAL · proposal §4.3 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-771 | Thay/quay vòng đồng hồ | Không cờ nếu đã ghi ngoại lệ (EX-202) |
| EX-772 | Căn trống thật (tiêu thụ 0 hợp lệ) | Đánh dấu "căn trống" để giảm cảnh báo giả |
| EX-773 | Mùa/đông người bất thường | Có ngưỡng thích nghi hoặc giải thích khi đóng cờ |
| EX-774 | Dữ liệu IoT giả lập | Gắn nguồn `giả lập`; không dùng để kết luận thực tế |

---

## 19. P-14 — Nhật ký thao tác và báo cáo (L9)

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-781 | **Nhật ký bất biến**: ghi người, thời điểm, hành động, đối tượng, giá trị trước/sau, lý do; không sửa/xóa | PROPOSAL · proposal L9; [S03] BR-AUD |
| BR-782 | Ghi nhật ký cho: thay đổi cư dân/quyền, phát hành/điều chỉnh phí, ghi/đảo thu, đổi trạng thái ticket, duyệt, đổi cấu hình, quét QR, đặt tiện ích, thao tác AI (gợi ý/quyết định) | PROPOSAL |
| BR-783 | Báo cáo cơ bản: công nợ (aging), ticket quá hạn, chỉ số bất thường, công việc bảo trì quá hạn, thất thoát nước, lượt QR | PROPOSAL · proposal L9 |
| BR-784 | Quyền xem báo cáo theo vai trò; BQT xem báo cáo tổng hợp và duyệt theo D-018, không xem PII chi tiết ngoài phạm vi duyệt | USER DECISION D-018; PROPOSAL |
| BR-785 | Retention giữ chỗ: nhật ký thao tác và chứng từ tài chính **giữ toàn bộ**; log QR và ảnh đồng hồ 12 tháng. Phải đối chiếu luật (A09) | USER DECISION · §14.2; C13 (không lấy số từ brochure) |
| BR-786 | Báo cáo cuối tháng theo quy định; công khai thu–chi cho cư dân do BQL thực hiện ngoài hệ thống (mốc ngày 5–10 chưa xác nhận hiện hành) | SOURCE CLAIM · S02 L70, L109–113 |
| BR-787 | Báo cáo xuất được (file) cho Excel; không đồng bộ hai chiều | USER DECISION · §14.1 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-781 | Sai dữ liệu nhật ký do lỗi hệ thống | Không sửa; thêm bản ghi đính chính |
| EX-782 | Yêu cầu xóa dữ liệu cá nhân từ cư dân | Chưa xác định (luật PII, A09); ghi vào mục mở |

---

## 20. P-16 — Đặt tiện ích chung (U1)

Chỉ tiện ích **thuộc chung cư và do chung cư quản lý**; không tính phí/cọc/phạt hủy; danh mục sẽ do người dùng cung cấp sau (boundary §5.6 là mẫu).

| Mục | Nội dung |
|---|---|
| Mục tiêu | Cư dân đặt chỗ công bằng, không chồng lịch; BQL biết lượt dùng |
| Actor | A-01…A-03, A-05 (duyệt đặc biệt, cấu hình), A-04 |
| Trigger | Cư dân chọn tiện ích/khung giờ |
| Output | Lượt đặt (ST-11), thông báo xác nhận, lịch sử sử dụng |

```mermaid
flowchart TD
  S(["Cư dân chọn tiện ích và khung giờ"]) --> A{"Quan hệ cư trú hiệu lực?"}
  A -- "Không" --> A1["Từ chối"]
  A -- "Có" --> B{"Chế độ đặt của tiện ích?"}
  B -- "Không cần đặt" --> B1["Hiển thị giờ mở, không đặt"]
  B -- "Theo slot / sức chứa" --> C["Kiểm tra: slot trống, sức chứa,<br/>quota, thời gian đệm, giờ mở"]
  C --> D{"Hợp lệ?"}
  D -- "Không" --> D1["Từ chối kèm lý do (EX-791)"]
  D -- "Có" --> E{"Cần BQL duyệt?<br/>(cấu hình từng tiện ích)"}
  E -- "Có" --> F["A-05 duyệt"]
  F --> G{"Đồng ý?"}
  G -- "Không" --> D1
  G -- "Có" --> H
  E -- "Không" --> H["Xác nhận tự động,<br/>giữ chỗ (giao dịch nguyên tử)"]
  H --> I["Thông báo xác nhận L8"]
  I --> J["Đến giờ: sử dụng, ghi nhận<br/>(hoặc không đến)"]
  J --> K(["Hoàn thành / hủy / không đến"])
```

| Mã | Quy tắc | Nhãn · Nguồn |
|---|---|---|
| BR-791 | Mô hình: tiện ích – tài nguyên – khung giờ – quy tắc đặt – lượt đặt – xác nhận/hủy | SOURCE CLAIM · SaLink L125–126; proposal §2 |
| BR-792 | Mỗi tiện ích có **chế độ đặt**: `theo slot` · `theo sức chứa` · `không cần đặt`; hồ bơi/gym có thể không hợp slot | PROPOSAL · boundary §5.6; SaLink L126 |
| BR-793 | **Xác nhận tự động** theo sức chứa/quota/xung đột; BQL duyệt tay chỉ cho tiện ích/trường hợp cấu hình | USER DECISION · §14.3 |
| BR-794 | **Quota** theo tiện ích, cấu hình (giữ chỗ: 2 lượt/tuần/căn, 1 lượt chờ cùng lúc); **thời gian đệm** giữa slot cấu hình | USER DECISION · §14.3 |
| BR-795 | **Không tính phí/cọc/phạt hủy** trong hệ thống; nếu cần ghi như khoản thủ công qua L3/L5 | USER DECISION · D-025 |
| BR-796 | **Không chặn đặt vì nợ phí**; chỉ hiển thị cảnh báo cho BQL | USER DECISION · §14.3; C06 |
| BR-797 | Khách đi cùng: ghi **số khách** mỗi lượt, giới hạn sức chứa; **không** tạo QR khách riêng (cư dân dùng P-10 nếu cần vào cổng) | USER DECISION · §14.3 |
| BR-798 | Đặt chỗ chống chồng lịch phía máy chủ (giao dịch nguyên tử); hủy trước giờ bắt đầu (giữ chỗ: 2 giờ) trả quota; **không đến** (no-show) ghi nhận, vượt ngưỡng cảnh báo (giữ chỗ: 3 lần/quý → nhắc, không khóa) | PROPOSAL · proposal §2 (quota, đệm khó); ASSUMPTION |
| BR-799 | Đổi/hủy sau khi đã xác nhận: cập nhật trạng thái và thông báo; **không cấp quyền mở cửa/thiết bị** (ngoài phạm vi) nên không có bước thu hồi quyền thiết bị | SOURCE CLAIM · [S13] §4.3, [S14] L42/L48; boundary E-07 |
| BR-799a | Danh mục tiện ích, giờ mở, sức chứa, nội quy sử dụng: **cấu hình bởi BQL** (A-05/A-12), có ngày hiệu lực; bảo trì/đóng cửa tạm thời hủy các lượt đã đặt kèm thông báo | PROPOSAL |
| BR-799b | Tiện ích/dịch vụ của **bên ngoài** (thợ, ki-ốt, OTA) ngoài phạm vi | USER DECISION · BA-10 |

| Mã | Ngoại lệ | Xử lý đề xuất |
|---|---|---|
| EX-791 | Hết slot / hết quota / trong thời gian đệm | Từ chối, gợi ý slot kế tiếp |
| EX-792 | Hai người đặt cùng slot cùng lúc | Giao dịch nguyên tử: một người thành công |
| EX-793 | Tiện ích đóng bảo trì sau khi có lượt đặt | Hủy lượt, thông báo, trả quota |
| EX-794 | Người đặt rời đi (quan hệ cư trú kết thúc) | Hủy lượt tương lai |
| EX-795 | Người đặt nợ phí | Cảnh báo BQL, không chặn |
| EX-796 | Sử dụng ngoài giờ/vi phạm nội quy | Ngoài hệ thống; ghi nhận sự cố nếu cần |

---

## 21. Vòng đời trạng thái — 003b

### ST-07 Ticket

```mermaid
stateDiagram-v2
  [*] --> Moi
  Moi --> DaTiepNhan: tiếp nhận
  DaTiepNhan --> DaPhanCong: phân loại, giao
  DaPhanCong --> DangXuLy
  DangXuLy --> ChoVatTu: chờ vật tư
  ChoVatTu --> DangXuLy
  DangXuLy --> ChoXacNhan: sửa xong
  ChoXacNhan --> Dong: cư dân xác nhận
  ChoXacNhan --> MoLai: không đạt
  MoLai --> DaPhanCong
  ChoXacNhan --> Dong: hết hạn, không phản hồi
  DaTiepNhan --> Dong: không thuộc BQL
  Dong --> MoLai: mở lại trong hạn
  Dong --> [*]
```

*Cập nhật 19/10/2026 (USER DECISION, F-03):* thêm chuyển **Đóng → Mở lại** trong hạn mở lại (FR-TKT-04, FR-TKT-06; áp dụng cả ca tự đóng \"chưa có phản hồi\").

### ST-08 Work order (từ ticket hoặc lịch bảo trì)

```mermaid
stateDiagram-v2
  [*] --> DaTao
  DaTao --> DaGiao
  DaGiao --> DangLam: quét QR đúng người, đúng ca
  DangLam --> DaNop: nộp kết quả + ảnh
  DaNop --> DaXacNhan: BQL xác nhận
  DaNop --> DangLam: không đạt
  DaGiao --> TamHoan
  TamHoan --> DaGiao
  DaXacNhan --> [*]
```

### ST-09 Công việc bảo trì theo lịch

```mermaid
stateDiagram-v2
  [*] --> DenHan: hệ thống sinh việc
  DenHan --> DaGiao
  DaGiao --> HoanThanh
  DaGiao --> QuaHan: quá hạn
  QuaHan --> HoanThanh
  HoanThanh --> [*]
```

### ST-10 QR cho phép vào (khách/shipper/chuyển đồ/thi công)

```mermaid
stateDiagram-v2
  [*] --> ChoDuyet: chuyển đồ / thi công
  [*] --> HieuLuc: khách / shipper
  ChoDuyet --> HieuLuc: duyệt
  ChoDuyet --> TuChoi
  HieuLuc --> DaDung: lượt cuối
  HieuLuc --> HetHan
  HieuLuc --> ThuHoi
  DaDung --> [*]
  HetHan --> [*]
  ThuHoi --> [*]
  TuChoi --> [*]
```

### ST-11 Lượt đặt tiện ích

```mermaid
stateDiagram-v2
  [*] --> ChoDuyet: tiện ích cần duyệt
  [*] --> DaXacNhan: tự động
  ChoDuyet --> DaXacNhan
  ChoDuyet --> TuChoi
  DaXacNhan --> DaHuy: hủy trước giờ
  DaXacNhan --> HoanThanh: đã dùng
  DaXacNhan --> KhongDen: no-show
  DaXacNhan --> DaHuy: tiện ích đóng / quan hệ kết thúc
  DaHuy --> [*]
  HoanThanh --> [*]
  KhongDen --> [*]
  TuChoi --> [*]
```

### ST-12 Thông báo

```mermaid
stateDiagram-v2
  [*] --> DaTao
  DaTao --> ChoDuyet: cần duyệt
  ChoDuyet --> DaPhatHanh
  DaTao --> DaPhatHanh: không cần duyệt
  DaPhatHanh --> DaGui: ghi từng người nhận
  DaGui --> DaNhan
  DaGui --> GuiLoi
  GuiLoi --> DaGui: thử lại
  DaNhan --> DaDoc
  DaDoc --> [*]
```

*Cập nhật 19/10/2026 (USER DECISION, F-04, F-06):* (a) ST-08 là vòng đời **thực thi**, ST-09 là vòng đời **việc theo lịch** do hệ thống sinh; ST-09 Hoàn thành tương đương ST-08 Đã xác nhận — giữ hai vòng đời. (b) ST-12 gồm hai cấp: cấp thông báo (Đã tạo, Chờ duyệt, Đã phát hành) và cấp bản gửi theo người nhận (Đã gửi, Gửi lỗi, Đã nhận, Đã đọc); giữ một sơ đồ, khi thiết kế tách thành hai vòng đời.

### ST-13 Kỳ thanh toán (bổ sung 19/10/2026, F-05)

```mermaid
stateDiagram-v2
  [*] --> Mo: mở kỳ
  Mo --> Khoa: Trưởng/phó BQL xác nhận báo cáo kỳ
  Khoa --> [*]
```

Sau khi Khóa, chỉ sửa qua điều chỉnh ghi vào kỳ hiện tại (FR-MTR-07, FR-PAY-14, BR-505). Thời điểm và người khóa theo mặc định O-01. *Nhãn:* PROPOSAL, USER DECISION (đồng ý thêm ST, 19/10/2026).

### ST-14 Sự cố khẩn (bổ sung 19/10/2026, F-05)

```mermaid
stateDiagram-v2
  [*] --> GhiNhan: báo sự cố khẩn
  GhiNhan --> DangXuLy: có người phụ trách
  DangXuLy --> DaPhucHoi: người xác nhận phục hồi
  DaPhucHoi --> Dong: ghi đủ diễn biến, báo cáo BQL
  GhiNhan --> HaMuc: không phải khẩn
  DangXuLy --> HaMuc: không phải khẩn
  HaMuc --> [*]: tiếp P-06
  Dong --> [*]
```

Không đóng khi chưa có xác nhận phục hồi (FR-EMG-02, BR-716); mọi ca khẩn có người phụ trách ngay khi tạo (FR-EMG-01, BR-711); hạ mức theo EX-712. *Nhãn:* PROPOSAL, USER DECISION (đồng ý thêm ST, 19/10/2026).

---

## 22. Truy vết — 003b

| Quy trình | Khả năng | Actor chính | Nguồn chính |
|---|---|---|---|
| P-06 | L6 (A1) | A-05, A-10, A-08 | S02 L315–337, L169; proposal L6; BA-13 |
| P-07 | L6, L8 | A-09, A-08 | S02 L153–199, L89–91; D-022 |
| P-08 | L7, Q1 | A-08, A-04, A-13 | S02 L129–175; proposal Q1; D-018 |
| P-09 | L8 | A-05, A-04 | S02 L46–48; [S08] §7; §14.2 |
| P-10 | Q2, Q3 | A-01…A-03, A-09 | proposal Q2–Q3; BA-11, BA-12; §14.2 |
| P-11 | A1 | A-10 | proposal A1; D-022 |
| P-12 | A2 | A-01…A-03 | proposal A2; D-022 |
| P-13 | A3 | A-08, A-06 | proposal A3; D-020; S02 L165 |
| P-14 | L9 | A-04, A-12, A-13 | proposal L9; §14.2 |
| P-16 | U1 | A-01…A-03, A-05 | D-025; §14.3; SaLink L125–126 |

## 23. Mục mở phát sinh ở 003b (không tự trả lời)

| ID | Câu hỏi | Mặc định đang dùng | Liên quan |
|---|---|---|---|
| O-11 | Hạn xử lý theo mức ưu tiên, hạn mở lại ticket, hạn tự đóng khi không phản hồi (BR-706, BR-707, EX-703) | Giữ chỗ: khẩn ngay / cao trong ngày / thường 3 ngày làm việc; mở lại 7 ngày; tự đóng 3 ngày | Q06 |
| O-12 | Ai là "điều phối viên" thực tế trong BQL nhỏ (mỗi vị trí 1 người — S02)? (A-10) | Hành chính/CSKH kiêm; cấu hình | Q06, S02 L24–78 |
| O-13 | Gom nhiều ticket vào ticket gốc có thật không? (BR-709b) | Có, tùy chọn | Q06 |
| O-14 | Hồ bơi/gym theo hội viên hay slot? (BR-792) | Cấu hình từng tiện ích | U1, danh mục |
| O-15 | Giữ chỗ cho khách (BR-744/745), giới hạn QR mỗi căn, hạn và lượt | Hạn 1 ngày, 2 lượt, tối đa 5 QR hiệu lực | Q08 |
| O-16 | Quy trình thật của chuyển đồ, thi công, đặt cọc, lịch thang hàng (BR-749a) | Ngoài hệ thống; QR theo ngày | Q08 |
| O-17 | Thông báo giấy tại sảnh cho người không có app: hệ thống ghi nhận (BR-734)? | Ghi nhận đã dán | Q09 |
| O-18 | Offline: kỹ thuật điền checklist khi mất mạng, bảo vệ ghi sổ (EX-723, EX-743) | Nhập bù; thiết kế sau | Q08, Q11 |
| O-19 | Có yêu cầu xóa dữ liệu cá nhân của cư dân? (EX-782) | Chưa xác định | A09 |
| O-20 | Ma trận chức danh thực tế của S02 (một người mỗi vị trí) có đủ để tách người lập/duyệt/ghi thu? | Tách khi có thể; cấu hình tắt trong demo | O-07 |

## 24. Checkpoint 003b / TASK-003

- *Đã xong:* 003a (6 quy trình) + 003b (10 quy trình: P-06…P-14, P-16), thêm ST-07…ST-12 và mục mở O-11…O-20.
- *Quyết định mới:* không có USER DECISION mới. Người dùng đã xác nhận BR-105, BR-401, BR-403, BR-504, BR-505 và O-01…O-10 (18/10/2026); các BR của 003b là SOURCE CLAIM/PROPOSAL/ASSUMPTION có nhãn.
- *Chờ:* xác nhận O-11…O-20 (có mặc định); đặc biệt BR-707 (hạn xử lý), BR-744 (QR khách), BR-798 (quota/hủy/no-show) là giá trị giữ chỗ.
- *Bước tiếp:* TASK-004 (tiêu chí thành công và kế hoạch đánh giá).
