# Bảng FR → kiểm thử (RC 04/12) — v0.1, BẢN NHÁP chờ người dùng duyệt

**Ngày:** 01/12/2026 · **Mã được kiểm:** `main` tại `534d109` (trích dẫn vào `FeePages.test.tsx` đã dời theo `432d920`) · **Nguồn FR:** `docs/requirements/srs-v0.1.md` §4 (146 FR).
Tài liệu này là bảng truy vết, không phải kết quả nghiệm thu và không đổi yêu cầu nào.

## 1. Cách lập và mức tin cậy

- 7 lượt `haiku-scout` (mỗi nhóm module một lượt) mở thân ca test, đối chiếu tiêu chí chấp nhận (AC) và trả về `tệp:dòng` kèm đoạn khẳng định.
- Script đối chiếu lại **mọi trích dẫn**: tệp tồn tại và đúng dòng chứa đoạn được trích (2 dòng lệch 1 đã sửa).
- **Soát tay (01/12/2026)** 14 dòng «Có test» có trích dẫn mỏng, đối chiếu AC ở SRS §4 với thân ca test: FR-TKT-02, TKT-06, EMG-02, FEE-03, FEE-04, FEE-06, AMN-02, QR-04, QR-06, AI-09, AI-11, AI-13, PAY-03, MTR-07. Hạ một dòng (FR-TKT-02 → Một phần); 13 dòng giữ «Có test», một số được bổ sung bằng chứng hoặc ghi chú giới hạn.
- **Chưa soát tay:** mọi dòng «Có test» còn lại. Script chỉ chứng minh khẳng định tồn tại, không chứng minh nó đủ mọi vế Given/When/Then; trạng thái các dòng đó là đánh giá sơ bộ.
- Không chạy test cục bộ (D-137). Trạng thái chạy lấy từ GitHub Actions trên `534d109`: `ci` (run 46609820929) và `e2e` (run 46609820687) đều `success`.
- Không liệt kê mọi test liên quan, chỉ 1–3 bằng chứng mạnh nhất. «Chưa thấy» nghĩa là chưa tìm ra trong các tệp đã đọc.

**Trạng thái:** *Có test* = mọi vế AC chính có khẳng định · *Một phần* = chỉ một số vế · *Chưa có* = không thấy test · *Chưa có (rà soát)* = AC ghi kiểm bằng rà soát (R) · *Cắt* = FR-SIM theo D-117.

## 2. Test nào chạy ở đâu

| Bộ test | Lệnh / workflow | Chạy trong cổng PR `checks`? |
|---|---|---|
| `apps/api/test/**` (trừ `issue-bench`) | `npm test` | Có (CI đặt đủ biến DB nên nhóm `skipIf(!hasDb)` được bật; suy từ `ci.yml`, chưa đọc log từng ca) |
| `apps/web/src/**/*.test.ts(x)` | `npm test` | Có (jsdom, API giả) |
| `apps/api/src/modules/ai/{control,kb}/*.test.ts` | `test:modules` sau `db:reset` | Có |
| `tests/authz/harness/*.test.ts` | `npm run test:authz` | Có |
| `scripts/openapi_drift.test.mjs` | `node --test` | Có |
| **`apps/api/src/auth/admin/admin.test.ts`** | không lệnh nào gọi | **KHÔNG** (ngoài `include` của vitest API và của `test:modules`) |
| **`apps/api/test/fee/issue-bench.test.ts`** | cần `FEE_BENCH=1` | **KHÔNG** (CI không đặt biến) |
| `e2e/**/*.spec.ts` | workflow `e2e` | **KHÔNG**: chỉ chạy khi push `main` hoặc chạy tay (D-137) |

## 3. Tổng hợp

| Nhóm | Tổng | Có test | Một phần | Chưa có | Cắt |
|---|---|---|---|---|---|
| RES | 16 | 5 | 11 | 0 | 0 |
| AUTH | 7 | 4 | 3 | 0 | 0 |
| CFG | 2 | 0 | 2 | 0 | 0 |
| FEE | 11 | 6 | 4 | 1 | 0 |
| MTR | 9 | 6 | 3 | 0 | 0 |
| PAY | 18 | 10 | 8 | 0 | 0 |
| TKT | 10 | 3 | 7 | 0 | 0 |
| EMG | 5 | 4 | 1 | 0 | 0 |
| MNT | 9 | 7 | 2 | 0 | 0 |
| QR | 12 | 9 | 2 | 1 | 0 |
| NTF | 8 | 3 | 5 | 0 | 0 |
| AMN | 9 | 7 | 2 | 0 | 0 |
| AUD | 7 | 2 | 5 | 0 | 0 |
| AI | 16 | 14 | 2 | 0 | 0 |
| OCR | 3 | 2 | 0 | 1 | 0 |
| SIM | 4 | 0 | 0 | 0 | 4 |
| **Cộng** | **146** | **82** | **57** | **3** | **4** |

## 4. Việc nên xử lý trước

1. Yêu cầu FR-AUTH-07: bằng chứng duy nhất tìm được nằm ở `admin.test.ts`, không chạy trong CI. Đề xuất đưa tệp vào `test:modules` trước đóng băng mã (PR nhỏ, chưa làm).
2. Yêu cầu FR-FEE-01 (điện căn hộ tắt mặc định): chưa thấy test.
3. Yêu cầu FR-QR-12 và FR-OCR-03: AC là rà soát; FR-QR-12 chờ mục hạn chế trong quyển báo cáo.
4. Retention (FR-AUD-06, FR-QR-11): đã có test xóa nhật ký chốt và ảnh đồng hồ theo mốc 12 tháng. Còn thiếu: thời hạn cố định, chưa cấu hình được; `access_pass`/`guest_label` chưa được dọn.
5. Yêu cầu FR-TKT-04: AC ghi mở lại thì về «Đã phân công», test thấy trạng thái `reopened`; cần người dùng/nhóm đối chiếu.
6. Yêu cầu FR-QR-04: SRS ghi số lượt ((2)) và mã dùng 2 khi thiếu cấu hình (`QR_FALLBACK`), nhưng `db/seed/cfg-data.mjs` đặt `qr.default_uses` = 1 (brief `docs/handoff/codex/slice-15-s14.md` có ghi). Đây là tham số cấu hình được; cần người dùng chốt giá trị dùng khi demo.

## 5. Bảng chi tiết

Viết tắt đường dẫn: `A/` = `apps/api/test/` · `AS/` = `apps/api/src/` · `W/` = `apps/web/src/features/` · `Z/` = `tests/authz/harness/` · `E/` = `e2e/`. 
Dấu † = tệp không chạy trong CI; dấu ‡ = e2e, chỉ chạy trên `main`.

### RES

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-RES-01 | Một phần | `A/res/space.test.ts:191`<br>`A/res/space.test.ts:205` | Không có kiểm tra chặn phát hành phí khi căn thiếu loại diện tích (EX-302) |
| Yêu cầu: FR-RES-02 | Có test | `A/res/people.test.ts:210`<br>`A/res/people.test.ts:226` | — |
| Yêu cầu: FR-RES-03 | Một phần | `A/res/people.test.ts:237`<br>`A/res/people.test.ts:257`<br>`A/res/people.test.ts:281` | Người lập từ chối thiếu lý do chỉ kiểm 403 hoặc 422; ngày hiệu lực chưa khẳng định trực tiếp |
| Yêu cầu: FR-RES-04 | Có test | `A/res/residency-end.test.ts:282`<br>`A/res/residency-end.test.ts:488` | — |
| Yêu cầu: FR-RES-05 | Một phần | `A/res/residency-end.test.ts:306`<br>`A/qr/access-pass.test.ts:539`<br>`A/res/vehicle.test.ts:533` | Thu hồi được kiểm riêng từng module qua handler hoặc API lúc kết thúc; chưa có một kịch bản gộp đúng mốc 00:00 của ngày kết thúc |
| Yêu cầu: FR-RES-06 | Một phần | `A/res/people.test.ts:298`<br>`A/res/people.test.ts:318` | Không kiểm việc chuyển Trưởng/phó BQL xử lý khi thiếu ghi chú đồng sở hữu |
| Yêu cầu: FR-RES-07 | Một phần | `A/pay/payer-link.test.ts:485`<br>`A/pay/debt.test.ts:369` | Chưa kiểm quan hệ mới (người thuê mới) thấy nợ của căn theo quyền |
| Yêu cầu: FR-RES-08 | Một phần | `A/ntf/ntf.test.ts:598`<br>`A/ntf/ntf.test.ts:609`<br>`A/ntf/ntf.test.ts:615` | Chưa kiểm nhắc khi danh sách thay đổi, chu kỳ cấu hình được, nhật ký hoàn thành rà soát |
| Yêu cầu: FR-RES-09 | Một phần | `A/res/people.test.ts:365`<br>`A/res/people.test.ts:366` | Test dùng vai Hành chính (AC nói BQL); không khẳng định không gọi dịch vụ nhà nước |
| Yêu cầu: FR-RES-10 | Một phần | `A/res/residency-end.test.ts:254`<br>`A/res/residency-end.test.ts:279` | Chưa kiểm thông báo phí đã phát hành giữ nguyên và việc đề nghị tạo điều chỉnh |
| Yêu cầu: FR-RES-11 | Có test | `A/res/vehicle.test.ts:239`<br>`A/res/vehicle.test.ts:271` | — |
| Yêu cầu: FR-RES-12 | Một phần | `A/res/vehicle.test.ts:462`<br>`A/res/vehicle.test.ts:463` | Không có khẳng định hệ thống không gọi thiết bị |
| Yêu cầu: FR-RES-13 | Một phần | `A/res/vehicle.test.ts:345`<br>`A/res/vehicle.test.ts:360` | Chỉ kiểm số xe theo ngày; chưa kiểm phí xe đổi từ kỳ sau ở module phí |
| Yêu cầu: FR-RES-14 | Có test | `A/res/vehicle.test.ts:288`<br>`A/res/vehicle.test.ts:294` | — |
| Yêu cầu: FR-RES-15 | Có test | `A/res/vehicle.test.ts:394`<br>`A/res/vehicle.test.ts:403`<br>`W/vehicle/VehiclePage.test.tsx:127` | — |
| Yêu cầu: FR-RES-16 | Một phần | `A/res/history-source.test.ts:37`<br>`A/res/history.test.ts:161` | Lịch sử cá nhân chỉ kiểm nguồn cư trú; ticket, đặt chỗ, QR, thông báo, giao dịch chưa có nguồn |

### AUTH

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-AUTH-01 | Một phần | `A/auth/auth.test.ts:256` | Chỉ kiểm vai trò trả về ở /me, chưa kiểm dữ liệu truy cập được ở hai căn |
| Yêu cầu: FR-AUTH-02 | Có test | `Z/guard.test.ts:197`<br>`Z/nt-a.test.ts:111` | — |
| Yêu cầu: FR-AUTH-03 | Một phần | `Z/policy.test.ts:203`<br>`Z/policy.test.ts:189` | Ở tầng Policy mới thấy phí và hồ sơ người; chưa gom bằng chứng 404 cho ticket, đặt chỗ, xe của căn khác |
| Yêu cầu: FR-AUTH-04 | Có test | `A/fee/replacement.test.ts:450`<br>`A/fee/correction.test.ts:784`<br>`A/cfg/config-write.test.ts:183` | — |
| Yêu cầu: FR-AUTH-05 | Có test | `Z/policy.test.ts:136`<br>`Z/policy.test.ts:141` | — |
| Yêu cầu: FR-AUTH-06 | Một phần | `Z/policy.test.ts:283`<br>`Z/policy.test.ts:273` | Chưa kiểm Bảo vệ không thấy công nợ; chưa kiểm tệp xuất không chứa PII thừa ngoài tiêu đề cột |
| Yêu cầu: FR-AUTH-07 | Có test | `AS/auth/admin/admin.test.ts:349`†<br>`AS/auth/admin/admin.test.ts:339`† | Bằng chứng duy nhất tìm được nằm ở tệp không chạy trong CI |

### CFG

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-CFG-01 | Một phần | `A/cfg/config-read.test.ts:161`<br>`A/cfg/config-write.test.ts:164` | Chưa kiểm ngày chốt trước ngày hiệu lực, đề nghị chưa duyệt không dùng cho dự thảo |
| Yêu cầu: FR-CFG-02 | Một phần | `A/cfg/config-write.test.ts:171`<br>`A/cfg/config-read.test.ts:176` | Chưa kiểm giá trị trước/sau trong nhật ký và thông báo đã phát hành không bị tính lại |

### FEE

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-FEE-01 | Chưa có | — | Chưa thấy khẳng định loại điện căn hộ tắt mặc định, không hiện trên thông báo, bật được bằng cấu hình |
| Yêu cầu: FR-FEE-02 | Có test | `A/fee/fee.calc.test.ts:22`<br>`A/fee/fee.calc.test.ts:29` | — |
| Yêu cầu: FR-FEE-03 | Có test | `A/fee/fee.calc.test.ts:44`<br>`A/fee/fee.calculator.test.ts:103` | — |
| Yêu cầu: FR-FEE-04 | Có test | `A/fee/fee.calc.test.ts:54`<br>`A/fee/fee.calculator.test.ts:117` | — |
| Yêu cầu: FR-FEE-05 | Có test | `A/fee/batch.test.ts:292`<br>`A/fee/batch.test.ts:276` | — |
| Yêu cầu: FR-FEE-06 | Có test | `A/fee/batch.test.ts:248`<br>`A/fee/fee.calculator.test.ts:112`<br>`A/fee/batch.test.ts:298` | — |
| Yêu cầu: FR-FEE-07 | Một phần | `A/fee/batch.test.ts:345`<br>`A/fee/batch.test.ts:337` | Chưa kiểm BQT từ chối trả về; sửa lô đã trình chỉ kiểm bị 409, chưa kiểm bắt buộc trình lại |
| Yêu cầu: FR-FEE-08 | Một phần | `A/fee/batch.test.ts:439`<br>`A/fee/batch.test.ts:421` | Chặn sửa sau phát hành kiểm ở tầng DB, chưa qua API; chưa kiểm nhánh chưa đóng sổ |
| Yêu cầu: FR-FEE-09 | Một phần | `A/fee/issue-policy.test.ts:78`<br>`A/fee/fee.calculator.test.ts:127` | Chưa kiểm dòng bổ sung tham chiếu kỳ gốc và chia theo by_days khi có chỉ số bổ sung |
| Yêu cầu: FR-FEE-10 | Một phần | `A/fee/fee.calc.test.ts:83`<br>`A/fee/fee.calculator.test.ts:167` | Chưa khẳng định không có phí trễ hạn tự động; mới kiểm VAT và làm tròn mặc định |
| Yêu cầu: FR-FEE-11 | Có test | `A/fee/batch.test.ts:256`<br>`W/fee/FeePages.test.tsx:248` | — |

### MTR

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-MTR-01 | Có test | `A/mtr/metering.test.ts:268`<br>`W/meter/MeterPage.test.tsx:90`<br>`A/mtr/metering.test.ts:273` | — |
| Yêu cầu: FR-MTR-02 | Có test | `A/mtr/metering.test.ts:285`<br>`A/mtr/metering.test.ts:277` | — |
| Yêu cầu: FR-MTR-03 | Có test | `A/mtr/metering.test.ts:384`<br>`A/mtr/metering.test.ts:364` | — |
| Yêu cầu: FR-MTR-04 | Có test | `A/mtr/metering.test.ts:345`<br>`A/mtr/metering.test.ts:349` | — |
| Yêu cầu: FR-MTR-05 | Một phần | `A/mtr/metering.test.ts:334`<br>`A/mtr/metering.test.ts:336` | Phần dùng đồng hồ tổng để đối chiếu nằm ở FR-AI-14, không kiểm trong nhóm chỉ số |
| Yêu cầu: FR-MTR-06 | Có test | `A/mtr/metering.test.ts:447`<br>`A/fee/fee.calculator.test.ts:127` | — |
| Yêu cầu: FR-MTR-07 | Có test | `A/mtr/metering.test.ts:431`<br>`A/mtr/metering.test.ts:452`<br>`A/fee/correction.test.ts:472` | — |
| Yêu cầu: FR-MTR-08 | Một phần | `A/mtr/metering.test.ts:392`<br>`A/mtr/metering.test.ts:394` | Chưa kiểm nợ vẫn gắn căn sau khi quan hệ kết thúc giữa kỳ |
| Yêu cầu: FR-MTR-09 | Một phần | `A/fee/correction.test.ts:445`<br>`A/fee/correction.test.ts:481`<br>`A/fee/correction.test.ts:530` | Chưa kiểm hai đính chính đồng thời cho cùng điểm đọc và việc không trừ tiền đã thanh toán |

### PAY

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-PAY-01 | Có test | `A/pay/payment.test.ts:274`<br>`A/pay/payment.test.ts:332` | — |
| Yêu cầu: FR-PAY-02 | Có test | `A/pay/payment.test.ts:276`<br>`A/pay/payment.test.ts:281` | — |
| Yêu cầu: FR-PAY-03 | Có test | `A/fee/batch.test.ts:403`<br>`A/pay/payment.test.ts:295`<br>`A/fee/replacement.test.ts:436`<br>`A/pay/reversal.test.ts:842` | — |
| Yêu cầu: FR-PAY-04 | Có test | `A/pay/queue.test.ts:360`<br>`A/pay/queue.test.ts:362` | — |
| Yêu cầu: FR-PAY-05 | Một phần | `A/pay/payment.test.ts:550`<br>`E/demo/demo-01.spec.ts:173`‡ | Chặn sửa/xóa kiểm bằng quyền DB và giao diện; không gọi PATCH/DELETE qua HTTP |
| Yêu cầu: FR-PAY-06 | Có test | `A/pay/payment.test.ts:394`<br>`A/pay/payment.test.ts:398` | — |
| Yêu cầu: FR-PAY-07 | Một phần | `A/pay/queue.test.ts:527`<br>`A/pay/queue.test.ts:576` | Kiểm gợi ý và xác nhận; không kiểm adapter chỉ là mô phỏng |
| Yêu cầu: FR-PAY-08 | Một phần | `A/pay/payment.test.ts:522`<br>`A/pay/payment.test.ts:528` | Chỉ kiểm dữ liệu biên nhận qua API; chưa kiểm bản in/xuất |
| Yêu cầu: FR-PAY-09 | Một phần | `A/pay/debt.test.ts:569`<br>`A/pay/debt.test.ts:577` | Không cắt dịch vụ chỉ kiểm qua nội dung nhắc; kênh mô phỏng không kiểm riêng |
| Yêu cầu: FR-PAY-10 | Có test | `A/pay/debt.test.ts:514`<br>`A/pay/debt.test.ts:530`<br>`A/pay/debt.test.ts:533` | — |
| Yêu cầu: FR-PAY-11 | Có test | `A/pay/adjustment.test.ts:330`<br>`A/pay/adjustment.test.ts:332` | — |
| Yêu cầu: FR-PAY-12 | Một phần | `A/fee/replacement.test.ts:403`<br>`A/fee/replacement.test.ts:363`<br>`E/demo/demo-06.spec.ts:94`‡ | Nhánh hủy một thông báo đã có thu chưa kiểm; test hủy chỉ cho bản nháp |
| Yêu cầu: FR-PAY-13 | Có test | `A/pay/adjustment.test.ts:471`<br>`A/pay/adjustment.test.ts:382`<br>`A/pay/adjustment.test.ts:489` | — |
| Yêu cầu: FR-PAY-14 | Có test | `A/pay/adjustment.test.ts:512`<br>`A/pay/adjustment.test.ts:517` | — |
| Yêu cầu: FR-PAY-15 | Một phần | `A/pay/reversal.test.ts:736`<br>`A/pay/reversal.test.ts:741` | Chưa khẳng định lý do trên cả hai bút toán và liên kết giữa bút toán đảo với bút toán ghi lại |
| Yêu cầu: FR-PAY-16 | Một phần | `A/pay/adjustment.test.ts:423`<br>`A/pay/adjustment.test.ts:425` | Chỉ kiểm bản ghi thông báo; chưa kiểm cư dân thấy liên kết tới bản gốc |
| Yêu cầu: FR-PAY-17 | Có test | `A/pay/adjustment.test.ts:440`<br>`A/pay/adjustment.test.ts:442` | — |
| Yêu cầu: FR-PAY-18 | Một phần | `A/pay/period-close.test.ts:392`<br>`A/pay/period-close.test.ts:471`<br>`A/pay/period-close.test.ts:577` | Chưa kiểm nhánh hoãn có lý do cho thông báo chưa phát hành |

### TKT

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-TKT-01 | Có test | `A/tkt/tickets.test.ts:270`<br>`A/tkt/tickets.test.ts:273` | — |
| Yêu cầu: FR-TKT-02 | Một phần | `A/tkt/tickets.test.ts:577`<br>`A/tkt/tickets.test.ts:570` | Chỉ kiểm bắt buộc nhập hướng dẫn và ticket đóng `out_of_scope`; chưa khẳng định nội dung hướng dẫn được lưu hay cư dân thấy; chưa thấy ca phân loại «công cộng» |
| Yêu cầu: FR-TKT-03 | Một phần | `A/tkt/tickets.test.ts:598` | Chưa khẳng định thời gian dự kiến; chưa kiểm nhà thầu không đăng nhập được |
| Yêu cầu: FR-TKT-04 | Một phần | `A/tkt/tickets.test.ts:488`<br>`W/tkt/TicketPage.test.tsx:133` | AC ghi mở lại thì về Đã phân công; test thấy trạng thái reopened, cần đối chiếu AC |
| Yêu cầu: FR-TKT-05 | Có test | `A/tkt/tickets.test.ts:555`<br>`A/tkt/tickets.test.ts:551` | — |
| Yêu cầu: FR-TKT-06 | Có test | `A/tkt/tickets.test.ts:515`<br>`A/tkt/tickets.test.ts:523`<br>`A/tkt/tickets.test.ts:375`<br>`A/tkt/tickets.test.ts:398` | Nhãn hiển thị không kiểm, chỉ mã lý do đóng |
| Yêu cầu: FR-TKT-07 | Một phần | `A/tkt/tickets.test.ts:390` | Chưa đọc bản ghi xác nhận của BQL (ai, lúc nào) |
| Yêu cầu: FR-TKT-08 | Một phần | `A/tkt/tickets.test.ts:629`<br>`A/tkt/tickets.test.ts:635` | AC nêu 5 ticket, test gắn 2; số thông báo chỉ kiểm tối thiểu |
| Yêu cầu: FR-TKT-09 | Một phần | `A/tkt/tickets.test.ts:577` | Không khẳng định hệ thống không tự tạo khoản thu |
| Yêu cầu: FR-TKT-10 | Một phần | `A/tkt/tickets.test.ts:646`<br>`A/tkt/tickets.test.ts:651` | Chưa đối chiếu số quá hạn và bảo hành tồn; thời gian xử lý chỉ kiểm kiểu số |

### EMG

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-EMG-01 | Một phần | `A/tkt/incidents.test.ts:240`<br>`A/tkt/incidents.test.ts:909` | Chưa bật AI tắt/lỗi trong cùng test; chỉ Bảo vệ được kiểm mở hồ sơ |
| Yêu cầu: FR-EMG-02 | Có test | `A/tkt/incidents.test.ts:503`<br>`A/tkt/incidents.test.ts:516`<br>`A/tkt/incidents.test.ts:478` | — |
| Yêu cầu: FR-EMG-03 | Có test | `A/tkt/incidents.test.ts:397`<br>`W/tkt/IncidentPage.test.tsx:162` | — |
| Yêu cầu: FR-EMG-04 | Có test | `W/tkt/IncidentPage.test.tsx:89`<br>`A/tkt/incidents.test.ts:902` | — |
| Yêu cầu: FR-EMG-05 | Có test | `A/tkt/incidents.test.ts:780`<br>`A/tkt/incidents.test.ts:868` | — |

### MNT

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-MNT-01 | Có test | `A/mnt/maintenance.test.ts:324`<br>`A/mnt/maintenance.test.ts:327` | — |
| Yêu cầu: FR-MNT-02 | Một phần | `A/mnt/maintenance.test.ts:535`<br>`A/mnt/maintenance.test.ts:536` | Chưa khẳng định công việc của chu kỳ cũ còn nguyên sau khi đổi |
| Yêu cầu: FR-MNT-03 | Có test | `A/mnt/maintenance.test.ts:506`<br>`A/mnt/maintenance.test.ts:508` | — |
| Yêu cầu: FR-MNT-04 | Có test | `A/mnt/maintenance.test.ts:650`<br>`W/mnt/MaintenancePage.test.tsx:145` | — |
| Yêu cầu: FR-MNT-05 | Có test | `A/mnt/maintenance.test.ts:759`<br>`E/demo/demo-03.spec.ts:204`‡ | — |
| Yêu cầu: FR-MNT-06 | Có test | `A/mnt/maintenance.test.ts:465`<br>`A/mnt/maintenance.test.ts:442` | — |
| Yêu cầu: FR-MNT-07 | Có test | `A/mnt/maintenance.test.ts:803`<br>`A/mnt/maintenance.test.ts:831` | — |
| Yêu cầu: FR-MNT-08 | Có test | `A/mnt/maintenance.test.ts:713`<br>`A/mnt/maintenance.test.ts:714` | — |
| Yêu cầu: FR-MNT-09 | Một phần | `A/mnt/maintenance.test.ts:778`<br>`W/mnt/Buildings.test.tsx:140` | Không kiểm mệnh đề nhà thầu không có tài khoản |

### QR

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-QR-01 | Có test | `A/mnt/asset-qr.test.ts:320`<br>`A/mnt/asset-qr.test.ts:322` | — |
| Yêu cầu: FR-QR-02 | Có test | `A/mnt/asset-qr.test.ts:447`<br>`A/mnt/asset-qr.test.ts:442`<br>`A/mnt/asset-qr.test.ts:470` | — |
| Yêu cầu: FR-QR-03 | Có test | `A/mnt/asset-qr.test.ts:593`<br>`A/mnt/asset-qr.test.ts:613` | — |
| Yêu cầu: FR-QR-04 | Có test | `A/qr/access-pass.test.ts:332`<br>`A/qr/access-pass.test.ts:334`<br>`A/qr/access-pass.test.ts:244`<br>`A/qr/access-pass.test.ts:283` | Chưa khẳng định số lượt mặc định; seed đặt `qr.default_uses` = 1, SRS ghi ((2)) (xem §4) |
| Yêu cầu: FR-QR-05 | Có test | `A/qr/move-request.test.ts:249`<br>`A/qr/move-request.test.ts:330`<br>`W/qr/MoveRequests.test.tsx:137` | — |
| Yêu cầu: FR-QR-06 | Có test | `A/qr/gate-scan.test.ts:358`<br>`A/qr/access-pass.test.ts:372`<br>`A/qr/access-pass.test.ts:393` | — |
| Yêu cầu: FR-QR-07 | Có test | `A/qr/gate-scan.test.ts:450`<br>`A/qr/gate-scan.test.ts:369` | — |
| Yêu cầu: FR-QR-08 | Có test | `A/qr/gate-scan.test.ts:422`<br>`A/qr/gate-scan.test.ts:435` | — |
| Yêu cầu: FR-QR-09 | Một phần | `A/qr/gate-scan.test.ts:393`<br>`A/qr/gate-scan.test.ts:401`<br>`E/demo/demo-04.spec.ts:164`‡ | Không có test khẳng định hệ thống không điều khiển barrier, khóa, thang máy |
| Yêu cầu: FR-QR-10 | Có test | `A/qr/gate-scan.test.ts:632`<br>`A/qr/gate-scan.test.ts:633` | — |
| Yêu cầu: FR-QR-11 | Một phần | `A/qr/gate-scan.test.ts:686`<br>`A/qr/gate-scan.test.ts:724`<br>`A/qr/gate-scan.test.ts:736`<br>`A/retention/retention.test.ts:622` | Thời hạn 12 tháng cố định, chưa cấu hình được; chưa dọn `access_pass`/`guest_label` |
| Yêu cầu: FR-QR-12 | Chưa có (rà soát) | — | AC là rà soát mục hạn chế trong quyển báo cáo; quyển chưa viết |

### NTF

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-NTF-01 | Một phần | `A/ntf/ntf.test.ts:347`<br>`A/ntf/ntf.test.ts:329` | Chưa kiểm người có quan hệ đã hết hiệu lực không nhận |
| Yêu cầu: FR-NTF-02 | Một phần | `A/ntf/ntf.test.ts:288`<br>`A/ntf/ntf.test.ts:307` | Chưa kiểm nhánh thông báo phí theo FR-FEE-07; khẩn không cần duyệt chỉ suy ra từ hàm trợ giúp |
| Yêu cầu: FR-NTF-03 | Có test | `A/ntf/ntf.test.ts:350`<br>`A/ntf/ntf.test.ts:357`<br>`A/ntf/ntf.test.ts:366` | — |
| Yêu cầu: FR-NTF-04 | Một phần | `A/ntf/ntf.test.ts:345`<br>`A/ntf/ntf.test.ts:347` | Chưa có kịch bản riêng cho thông báo chứa nợ |
| Yêu cầu: FR-NTF-05 | Một phần | `A/ntf/ntf.test.ts:450`<br>`A/ntf/ntf.test.ts:438`<br>`A/ntf/push.test.ts:491` | Chưa có test giao diện cho nhãn gửi lỗi |
| Yêu cầu: FR-NTF-06 | Một phần | `A/ntf/ntf.test.ts:637`<br>`A/ntf/ntf.test.ts:580`<br>`W/ntf/NtfPages.test.tsx:87` | Danh sách chưa đọc trên web dùng dữ liệu giả; nhắc 48 giờ chỉ đếm dòng cảnh báo |
| Yêu cầu: FR-NTF-07 | Có test | `A/ntf/ntf.test.ts:661`<br>`A/ntf/ntf.test.ts:653`<br>`A/ntf/ntf.test.ts:494` | — |
| Yêu cầu: FR-NTF-08 | Có test | `A/ntf/ntf.test.ts:400`<br>`A/ntf/ntf.test.ts:429` | — |

### AMN

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-AMN-01 | Có test | `A/amn/amenity.test.ts:284`<br>`A/amn/amenity.test.ts:303` | — |
| Yêu cầu: FR-AMN-02 | Có test | `A/amn/amenity.test.ts:538`<br>`A/amn/amenity.test.ts:542`<br>`A/amn/amenity.test.ts:447`<br>`A/amn/amenity.test.ts:567` | — |
| Yêu cầu: FR-AMN-03 | Có test | `A/amn/amenity.test.ts:444`<br>`A/amn/amenity.test.ts:593` | — |
| Yêu cầu: FR-AMN-04 | Có test | `A/amn/amenity.test.ts:462`<br>`A/amn/amenity.test.ts:463` | — |
| Yêu cầu: FR-AMN-05 | Có test | `A/amn/amenity.test.ts:819`<br>`A/amn/amenity.test.ts:722`<br>`A/amn/amenity.test.ts:730` | — |
| Yêu cầu: FR-AMN-06 | Một phần | `A/amn/amenity.test.ts:746`<br>`A/amn/amenity.test.ts:354` | Phần không tự tạo khoản thu chỉ kiểm qua tên cột, không kiểm bảng phải thu sau khi đặt |
| Yêu cầu: FR-AMN-07 | Có test | `A/amn/amenity.test.ts:515`<br>`A/amn/amenity.test.ts:526` | — |
| Yêu cầu: FR-AMN-08 | Có test | `A/amn/amenity.test.ts:855`<br>`A/amn/amenity.test.ts:869` | — |
| Yêu cầu: FR-AMN-09 | Một phần | `A/amn/amenity.test.ts:981` | Chỉ kiểm không có route mở cửa/thiết bị trong openapi.json; phần còn lại là rà soát (R) |

### AUD

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-AUD-01 | Có test | `A/db/roles.test.ts:72`<br>`A/db/roles.test.ts:90`<br>`A/ops/ops-reports.test.ts:469` | — |
| Yêu cầu: FR-AUD-02 | Một phần | `A/cfg/config-write.test.ts:171`<br>`A/ops/ops-reports.test.ts:348`<br>`AS/auth/admin/admin.test.ts:349`† | Chưa có một bảng kiểm đủ mọi loại sự kiện của AC; tra chéo theo từng module chưa làm trong lượt này |
| Yêu cầu: FR-AUD-03 | Một phần | `A/ops/ops-reports.test.ts:253`<br>`A/ops/ops-reports.test.ts:258` | Báo cáo qua module OPS chủ yếu kiểm mã 200; số liệu công nợ và quét QR kiểm ở test của PAY và QR |
| Yêu cầu: FR-AUD-04 | Một phần | `A/ops/ops-reports.test.ts:265`<br>`A/ops/ops-reports.test.ts:266` | Chưa khẳng định báo cáo của BQT không chứa tên, SĐT, biển số |
| Yêu cầu: FR-AUD-05 | Một phần | `A/ops/ops-reports.test.ts:344`<br>`A/ops/ops-reports.test.ts:341` | Chưa kiểm xuất công nợ và việc không có chức năng nhập ngược |
| Yêu cầu: FR-AUD-06 | Một phần | `A/db/roles.test.ts:72`<br>`A/retention/retention.test.ts:622`<br>`A/retention/retention.test.ts:671`<br>`A/retention/retention.test.ts:719` | Thời hạn 12 tháng cố định, chưa cấu hình được |
| Yêu cầu: FR-AUD-07 | Có test | `A/ops/ops-reports.test.ts:408`<br>`A/ops/ops-reports.test.ts:409` | — |

### AI

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-AI-01 | Có test | `A/ai/a1-suggest.test.ts:267`<br>`W/tkt/TicketPage.test.tsx:237` | — |
| Yêu cầu: FR-AI-02 | Một phần | `A/ai/a1-suggest.test.ts:291`<br>`A/ai/a1-suggest.test.ts:315` | Chưa kiểm tạo ticket khi AI lỗi; mới kiểm lấy gợi ý và phân loại tay |
| Yêu cầu: FR-AI-03 | Có test | `A/ai/a1-suggest.test.ts:343`<br>`A/ai/a1-suggest.test.ts:344`<br>`W/tkt/TicketPage.test.tsx:293` | — |
| Yêu cầu: FR-AI-04 | Một phần | `A/ai/guard-baseline.test.ts:36`<br>`A/ai/guard-baseline.test.ts:26` | Kiểm bộ chặn payload; chưa kiểm nội dung thực gửi của từng luồng, phần cấu hình là rà soát (R) |
| Yêu cầu: FR-AI-05 | Có test | `A/ai/a1-suggest.test.ts:280`<br>`A/ai/a1-suggest.test.ts:283` | — |
| Yêu cầu: FR-AI-06 | Có test | `A/ai/a1-suggest.test.ts:392`<br>`A/ai/a1-suggest.test.ts:254` | — |
| Yêu cầu: FR-AI-07 | Có test | `AS/modules/ai/kb/kb.test.ts:340`<br>`AS/modules/ai/kb/kb.test.ts:219` | — |
| Yêu cầu: FR-AI-08 | Có test | `AS/modules/ai/kb/kb.test.ts:369`<br>`AS/modules/ai/kb/kb.test.ts:235` | — |
| Yêu cầu: FR-AI-09 | Có test | `AS/modules/ai/kb/kb.test.ts:362`<br>`AS/modules/ai/kb/kb.test.ts:369` | Hỏi bằng phiên cư dân (`ask` dùng `resident`); chặn bằng mẫu câu (`blockedQuestion`), cách hỏi ngoài mẫu không được ca này chứng minh |
| Yêu cầu: FR-AI-10 | Có test | `AS/modules/ai/kb/kb.test.ts:222`<br>`AS/modules/ai/kb/kb.test.ts:263` | — |
| Yêu cầu: FR-AI-11 | Có test | `AS/modules/ai/kb/kb.test.ts:42`<br>`AS/modules/ai/kb/kb.test.ts:370` | — |
| Yêu cầu: FR-AI-12 | Có test | `A/ai/anomaly-rules.test.ts:30`<br>`A/ai/anomaly.test.ts:289` | — |
| Yêu cầu: FR-AI-13 | Có test | `A/ai/anomaly.test.ts:335`<br>`A/ai/anomaly.test.ts:363` | — |
| Yêu cầu: FR-AI-14 | Có test | `A/ai/anomaly-rules.test.ts:73`<br>`A/ai/anomaly.test.ts:285`<br>`A/ai/anomaly.test.ts:380` | — |
| Yêu cầu: FR-AI-15 | Có test | `A/ai/anomaly-rules.test.ts:65`<br>`A/ai/anomaly.test.ts:302` | — |
| Yêu cầu: FR-AI-16 | Có test | `A/ai/gateway.test.ts:275`<br>`AS/modules/ai/control/control.test.ts:121`<br>`AS/modules/ai/control/control.test.ts:184` | — |

### OCR

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-OCR-01 | Có test | `W/meter/MeterPage.test.tsx:144`<br>`W/meter/MeterPage.test.tsx:146` | — |
| Yêu cầu: FR-OCR-02 | Có test | `A/mtr/metering.test.ts:489`<br>`A/mtr/metering.test.ts:490` | — |
| Yêu cầu: FR-OCR-03 | Chưa có (rà soát) | — | AC kiểm bằng rà soát: xem docs/evaluation/ocr-synthetic-v0.1.md §5 (kiểm kê giấy phép); không phải test |

### SIM

| Yêu cầu | Trạng thái | Bằng chứng (tệp:dòng) | Phần còn thiếu |
|---|---|---|---|
| Yêu cầu: FR-SIM-01 | Cắt (D-117) | — | Cắt theo D-117 (S20); không làm, không kiểm |
| Yêu cầu: FR-SIM-02 | Cắt (D-117) | — | Cắt theo D-117 (S20); không làm, không kiểm |
| Yêu cầu: FR-SIM-03 | Cắt (D-117) | — | Cắt theo D-117 (S20); không làm, không kiểm |
| Yêu cầu: FR-SIM-04 | Cắt (D-117) | — | Cắt theo D-117 (S20); không làm, không kiểm |

## Checkpoint

- **Đã xong:** ánh xạ đủ 146 FR; kiểm tự động vị trí trích dẫn; soát tay 14 dòng nêu ở §1.
- **Chưa xong:** soát tay các dòng «Có test» còn lại.
- **Quyết định:** không có; mọi đề xuất là PROPOSAL.
- **Bước tiếp:** người dùng duyệt; soát thêm trước đóng băng mã nếu còn thời gian.
