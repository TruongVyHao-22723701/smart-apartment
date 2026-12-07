# Đánh giá UX dashboard, điều hướng và vòng đời dữ liệu — v0.1 (07/12/2026)

Trạng thái: **PROPOSAL**. Đây là phân tích và đề xuất, chưa sửa code. Muốn triển khai phải được người dùng duyệt từng mục
ở §7. Đề xuất không thêm gói npm nào (biểu đồ vẫn vẽ tay bằng SVG, D-186).
Căn cứ: `main` tại `eea757e4` (#340). Ảnh màn hình ở `docs/plan/screens-analytics/` là dữ liệu mẫu, số liệu khớp
`ml/sim/README.md`. Chưa mở staging thật: staging chưa được reset và seed sau đợt đổi hướng.

Cách đọc: mỗi đề xuất đi theo thứ tự vấn đề → bằng chứng → phương án → khuyến nghị → công sức. Mức ưu tiên ghi
**Ngay** (trước buổi bảo vệ, rủi ro thấp), **Nên** (làm được trong tuần bảo vệ) hoặc **Sau** (hướng phát triển).

---

## 0. Tóm tắt

1. **Dashboard dày vì một trang ôm 4 việc.** `/analytics` vừa là trang tổng quan, vừa là trang phân tích xu hướng,
   vừa khoanh căn, vừa là danh sách việc. Ảnh `01-bql-tong-quan.png` cao 5.505 px ở bề ngang 1.280 px, tức khoảng 6
   màn hình. Trên trang có 5 dòng "Điều đáng chú ý", 7 thẻ số cùng cỡ, 2 biểu đồ, 1 bảng 12 dòng lặp lại biểu đồ, 1 lưới
   60 ô và 1 bảng việc. Mọi thứ đều được trình bày ngang nhau, nên người xem không biết nhìn đâu trước.
2. **Trang dài vì xếp "danh sách → chi tiết → biểu mẫu" chồng theo chiều dọc.** Cách này lặp lại ở khoảng 10 trang
   nghiệp vụ trên 450 dòng. Thư viện giao diện `apps/web/src/ui` chưa có Tabs. Chỉ `KnowledgePage` có tablist tự viết.
3. **Kiểu Kaggle (EDA) không hợp để thay dashboard vận hành.** Nên làm kết hợp: dashboard giữ dạng vận hành, thêm đúng 1
   biểu đồ phân bố để giải thích "căn giống mình", còn EDA đầy đủ để ở notebook phụ lục. Không cần thư viện mới.
4. **Dữ liệu "sống" một nửa.** Nước, phí, công nợ, phản ánh và cảnh báo được truy vấn trực tiếp mỗi lần mở trang, nên
   nhập giao dịch mới là số đổi theo. Nhưng **hồ sơ căn, điện và nhãn sự cố chỉ đến từ seed**. Mọi ngày tháng trong seed
   là **cố định** (kỳ cuối 11/2026). Mô hình dự báo được **biên dịch thành hằng số**, không tự huấn luyện lại. Sau 3–6
   tháng, dashboard vẫn hiện tháng 11/2026 như "tháng mới nhất" mà không báo cũ.
5. **Nên làm ngay** (khoảng 2–2,5 ngày công): sắp lại `/analytics` theo thứ bậc KPI → xu hướng → chi tiết và tách
   thành 3 tab có URL; thêm nhãn "Số liệu mới nhất: tháng …" kèm cảnh báo khi cũ; chuẩn bị kịch bản demo "dữ liệu sống"
   bằng các thao tác có sẵn, không cần code.

---

## 1. Phần 1 — Dashboard theo vai trò

### 1.1 Các trang có số liệu và biểu đồ

Có hai lớp dashboard chạy song song, chưa được ghép lại:
- **Trang chủ** (`features/dashboard/Dashboard.tsx`, cấu hình `features/dashboard/data.ts:333-621`): ô số (StatTile, có
  link) và biểu đồ thanh ngang bằng thẻ div (BarList). Không so với kỳ trước.
- **Tổng quan vận hành** (`/analytics`, `features/analytics/AnalyticsPage.tsx`, 953 dòng): biểu đồ SVG tự vẽ
  (`ui/charts/LineChart.tsx`, `Sparkline.tsx`, `StackedBar.tsx`, `HeatmapGrid.tsx`), có so với kỳ trước, cùng kỳ năm
  ngoái và nhóm căn giống nhau.

| Vai trò | Trang chủ (ô số / biểu đồ) | Trang số liệu khác | Câu hỏi nghiệp vụ mà trang trả lời |
|---|---|---|---|
| Trưởng BQL | 6 ô; 3 biểu đồ: phản ánh theo trạng thái, theo loại, công nợ theo tuổi nợ (`data.ts:464`) | `/analytics` đầy đủ; `/water-forecast`; `/anomalies`; `/reports`; `/model-evaluation`; `/incident-center` | "Tháng này có gì bất thường, căn nào cần kiểm tra, việc nào làm trước?" |
| Kế toán | 5 ô; 1 biểu đồ công nợ | `/analytics` (khối "Thu phí và công nợ" lên đầu, `AnalyticsPage.tsx:201`); `/debts`; `/reports` | "Thu được bao nhiêu, ai nợ lâu, tỷ lệ thu so với tháng trước?" |
| Thủ quỹ | 4 ô; 1 biểu đồ công nợ | Không có menu phân tích (`AppShell.tsx:157-167`) | "Hôm nay phải ghi thu, xử lý ngoại lệ QR nào?" |
| Ban quản trị | 4 ô; biểu đồ công nợ theo tuổi nợ (`data.ts:485`) | `/analytics` chỉ phần tổng quan (`AnalyticsPage.tsx:207`); `/reports`; `/audit-logs` | "BQL vận hành có ổn không, công nợ và sự cố ra sao?" |
| Kỹ thuật | 6 ô; 1 biểu đồ phản ánh được giao theo trạng thái (`data.ts:550`) | `/anomalies`; `/water-forecast` | "Tôi phải đi kiểm tra căn nào, cảnh báo nào chưa đóng?" |
| CSKH | 4 ô; không biểu đồ | `/analytics` = "Phản ánh theo tháng" (`AppShell.tsx:165`) | "Phản ánh tăng hay giảm, bao nhiêu phiếu quá hạn?" |
| Cư dân | 4 ô; không biểu đồ | `/my-usage` (`MyUsagePage.tsx`, 288 dòng) | "Nhà tôi dùng nhiều hay ít, có nghi rò rỉ không, phải đóng bao nhiêu?" |
| Quản trị hệ thống | 4 ô; 2 biểu đồ phản ánh (`data.ts:621`) | `/model-evaluation`; `/audit-logs`; `/admin/ai` | "AI chạy ổn không, có thao tác bất thường không?" |
| Bảo vệ | 2 ô | — | Không cần dashboard. |

### 1.2 Trùng lặp và nhiễu (bằng chứng)

| # | Vấn đề | Bằng chứng | Ảnh hưởng |
|---|---|---|---|
| T1 | Công nợ xuất hiện ở 4 chỗ với 3 cách vẽ khác nhau | Trang chủ `debtChart` (`data.ts:149`); thẻ "Tổng tiền còn nợ" có danh sách tuổi nợ bên trong (`AnalyticsPage.tsx:362`, `DebtList` :516); `FinanceSection` có `DebtBar` (:529, :554); `/debts` | Người xem không biết số nào là chuẩn; thẻ có bảng lồng bên trong làm vỡ hàng thẻ |
| T2 | Nước cả tòa theo tháng có ở 2 trang | `TrendSection` 24 kỳ (`AnalyticsPage.tsx:601`) và `/water-forecast` 12 kỳ (`WaterForecastPage.tsx:40`) | Hai biểu đồ, hai cách dự báo trình bày khác nhau |
| T3 | Cảnh báo nước có ở 3 chỗ | Thẻ "Cảnh báo đang mở" (:421), bảng "Căn cần kiểm tra" (:859), trang `/anomalies` | Chấp nhận được nếu mỗi chỗ có vai trò rõ (đếm / khoanh / xử lý), hiện chưa phân rõ |
| T4 | Biểu đồ thất thoát luôn kèm bảng 12 dòng lặp lại đúng số của biểu đồ | `ui/charts/StackedBar.tsx:136`: bảng luôn hiện, chỉ phần tiêu đề là `sr-only`; cột thứ 3 "Phần căn ghi vượt đồng hồ tổng" gần như luôn bằng 0 | Thêm khoảng 400 px không có thông tin mới |
| T5 | 7 thẻ số cùng cỡ, không xếp theo mức quan trọng | `Kpis` (:317-432): tỷ lệ căn có người ở, tỷ lệ thu, nợ, phiếu quá hạn, nước, điện (mô phỏng), cảnh báo | "Tỷ lệ căn có người ở" ít khi dẫn tới quyết định hằng tháng; thẻ "Điện (mô phỏng)" ngang hàng thẻ tiền |
| T6 | "Điều đáng chú ý" (5 dòng) và bảng "Căn cần kiểm tra" nói cùng một nội dung | `InsightsSection` (:270) và `AnomalySection` (:840) | Đọc hai lần cùng một danh sách |
| T7 | Trang chủ của Quản trị hệ thống có biểu đồ phản ánh | `data.ts:621` | Vai trò này không ra quyết định về phản ánh |
| T8 | Nút "Mở mọi phần giải thích" mở cùng lúc mọi khối giải thích | `ExplainAllToggle` (:181); ảnh `01b-…` | Trang dài thêm rất nhiều; hợp cho bài trình bày, không hợp khi dùng hằng ngày |

### 1.3 Đánh giá theo tiêu chí (`/analytics`, vai BQL)

| Tiêu chí | Hiện trạng | Đánh giá |
|---|---|---|
| Thứ bậc thông tin | Chú thích "Điều đáng chú ý" ở đầu (tốt), sau đó 7 thẻ ngang nhau | **Chưa đạt**: không có 3–4 số "chính" nổi lên |
| Số biểu đồ trên một màn hình | 6 khối trực quan và 2 bảng trên một trang | **Quá nhiều**; nên tối đa 1 biểu đồ chính và 3–4 thẻ số trong màn đầu |
| Loại biểu đồ hợp dữ liệu | Đường cho chuỗi thời gian, cột chồng cho thất thoát, lưới tầng × căn cho từng căn | **Đạt**. Riêng thất thoát nên vẽ đường "% thất thoát" có vạch ngưỡng 20% thay cột chồng: câu hỏi là "có vượt ngưỡng không", cột chồng buộc người xem tự tính |
| Nhãn, đơn vị | Có đơn vị (m³, kWh, triệu đồng, %) và câu giải thích | **Đạt** (#336) |
| Màu sắc | Đỏ cho cảnh báo, kèm chữ và icon | **Đạt** theo checklist §8 `docs/design/ui-motion-direction-v0.1.md` |
| Chú thích | Có chú giải dưới mỗi biểu đồ | **Đạt**, nhưng chú giải của cột chồng có 3 mục, một mục luôn rỗng (T4) |
| So với kỳ trước | Có tháng trước, cùng kỳ năm trước, trung bình 6 kỳ, nhóm căn giống nhau | **Đạt**. Trang chủ thì **không có** |
| Bấm để xem chi tiết | Lưới → chi tiết căn (:830); bảng → phiếu (:901, :914); thẻ → không | **Một phần**: thẻ "Tổng tiền còn nợ" và "Phiếu quá hạn" nên mở `/debts`, `/tickets` đã lọc sẵn |

### 1.4 Đề xuất bố cục (thứ tự: hàng KPI → xu hướng chính → chi tiết/bảng)

Nguyên tắc chung: màn đầu (khoảng 900 px) có đủ câu trả lời cho câu hỏi chính của vai trò. Mỗi biểu đồ có một câu hỏi
làm tiêu đề phụ. Mỗi thẻ số bấm được để xem danh sách đứng sau con số.

**D1. `/analytics` — Trưởng BQL** (Ngay)

| Vùng | Nội dung | Câu hỏi trả lời |
|---|---|---|
| Đầu trang | Tòa, tháng, nhãn "Dữ liệu giả lập", nhãn "Số liệu mới nhất: tháng 11/2026" (xem §4.6 P1) | Đang xem gì, có cũ không? |
| Hàng KPI (4 thẻ) | Cảnh báo đang mở · Thất thoát nước tòa (%, so với ngưỡng 20%) · Tỷ lệ tiền đã thu (so với tháng trước) · Phiếu quá hạn | "Tháng này có gì phải xử lý?" |
| Xu hướng chính (1 biểu đồ) | Nước cả tòa 24 tháng (giữ nguyên) | "Tòa dùng nước bình thường không so với cùng kỳ?" |
| Việc cần làm | Gộp "Điều đáng chú ý" và "Căn cần kiểm tra" thành **một** danh sách có nút | "Làm gì trước?" |
| Tab "Từng căn" | Lưới tầng × căn + phân bố "căn giống mình" (§3.4) | "Căn nào lệch?" |
| Tab "Xu hướng" | Thất thoát dạng đường % có vạch 20% (thay cột chồng); điện (mô phỏng); phản ánh theo tháng | "Có xu hướng xấu dần không?" |
| Bỏ hoặc hạ cấp | Thẻ "Tỷ lệ căn có người ở" chuyển vào Tab "Xu hướng"; bảng 12 dòng của cột chồng thu vào `<details>` | — |

**D2. `/analytics` — Kế toán** (Ngay, cùng component): hàng KPI = Tỷ lệ tiền đã thu (so với tháng trước) · Tổng còn nợ ·
Nợ trên 90 ngày · Số căn chưa đóng. Xu hướng chính = tỷ lệ thu 12 tháng. Chi tiết = tuổi nợ (một biểu đồ, bỏ danh sách
nằm trong thẻ, sửa T1). Câu hỏi: "Tỷ lệ thu phí kỳ này so với kỳ trước?".

**D3. `/analytics` — CSKH "Phản ánh theo tháng"** (Nên): KPI = Phiếu mới · Đã đóng · Quá hạn · Thời gian xử lý trung
vị. Xu hướng = phiếu theo tháng. Chi tiết = **theo tòa và theo loại**, câu hỏi "Tòa nào đang có nhiều phản ánh quá
hạn?". Phần theo tòa hiện chưa có: phải mở rộng view `v_analytics_ticket_month`, khoảng 0,5 ngày.

**D4. `/analytics` — Ban quản trị** (giữ nguyên quyền chỉ đọc): 4 thẻ của D1 cộng tỷ lệ thu, không có danh sách căn.

**D5. Trang chủ các vai trò** (Nên): giữ dạng ô việc cần làm (đây là "hộp thư việc", hợp lý). Bỏ biểu đồ phản ánh ở
trang chủ Quản trị hệ thống (T7). Ở trang chủ BQL, thay 3 biểu đồ bằng 1 dòng "Xem Tổng quan vận hành →" để không còn
hai dashboard cạnh tranh. Mỗi ô số thêm "so với tháng trước" khi API có sẵn số.

**D6. `/my-usage` — Cư dân** (đã tốt, chỉnh nhỏ): giữ 2 thẻ đầu và khung cảnh báo. Đưa "Tiền phí của tháng này" lên
ngay dưới số m³ vì cư dân quan tâm tiền nhất. Biểu đồ 13 tháng giữ ở dưới.

**D7. `/water-forecast` và `/anomalies`** (Sau): nối `/water-forecast` vào Tab "Xu hướng" của `/analytics` để không còn
hai biểu đồ nước (T2). `/anomalies` giữ là trang xử lý của Kỹ thuật (không có biểu đồ, đúng vai trò).

---

## 2. Phần 2 — Trang dài, phải cuộn mới thấy chức năng

### 2.1 Các trang bị (sắp theo số dòng; "mẫu" = cách xếp các khối)

| Trang | Dòng | Vai trò chính | Mẫu (bằng chứng) |
|---|---|---|---|
| `tkt/IncidentPage.tsx` (Sự cố khẩn) | 1.028 | BQL, Kỹ thuật | Danh sách (:257) → chi tiết (:680) chồng dọc |
| `analytics/AnalyticsPage.tsx` | 953 | BQL, Kế toán, CSKH, BQT | 6–8 khối nối tiếp (§1) |
| `res/ResidencyPage.tsx` (Hồ sơ căn và cư trú) | 897 | CSKH, BQL | Tìm căn → chi tiết căn (:505) ở phía dưới |
| `fee/FeeBatchPage.tsx` (Thông báo phí) | 835 | Kế toán, BQL | Phạm vi (:181) → danh sách lô (:224) → chi tiết lô (:474) → phiếu giữ lại (:511) |
| `meter/MeterPage.tsx` (Chỉ số nước) | 683 | Kỹ thuật, Kế toán | Kỳ (:177) → danh sách chỉ số (:242) → nhập (:477) → thay đồng hồ (:604) |
| `vehicle/VehiclePage.tsx` (Xe và thẻ) | 652 | CSKH, Cư dân | Danh sách (:206) → đăng ký (:407) → thẻ (:610) |
| `ntf/StaffNoticesPage.tsx` | 624 | CSKH, BQL | Danh sách + các hộp thoại (đã dùng Dialog, ổn) |
| `admin/AccountAdminPage.tsx` | 586 | Quản trị hệ thống | Tạo (:136) → danh sách (:164) → chi tiết (:406) |
| `pay/AdjustmentPage.tsx`, `qr/AccessPassPage.tsx`, `qr/GateScanPage.tsx`, `faq/FaqDocumentsPage.tsx`, `tkt/TicketPage.tsx` | 458–530 | nhiều vai | Danh sách + biểu mẫu chồng dọc (chưa rà từng khối) |

Ngoài ra, ở **cư dân trên điện thoại**: `VehiclePage`, `AccessPassPage` (tạo QR và danh sách QR), `TicketPage` đều đặt
biểu mẫu và danh sách nối tiếp nhau. Menu cư dân trên màn hẹp là nút "Menu" mở danh sách (`AppShell.tsx:337-342`),
thanh trên cùng cố định (`PwaRoot.tsx:34`).

### 2.2 Phương án điều hướng

| Phương án | Ưu | Nhược | Hợp với |
|---|---|---|---|
| **A. Tab cố định đầu trang (sticky), mỗi tab có URL** (`/analytics?tab=can`, hoặc route con) | Thấy ngay các nhóm chức năng; giữ ngữ cảnh (tòa, tháng); link chia sẻ được; trên điện thoại cuộn ngang được | Phải làm component Tabs mới (ARIA tablist, bàn phím); dời khối vào tab làm hỏng các câu kiểm `getByRole` trong e2e | Trang phân tích có 3–4 nhóm độc lập (`/analytics`, `/model-evaluation`) |
| **B. Tách trang con** (`/analytics/units`, `/analytics/trends`) | Mỗi trang ngắn; phân quyền theo route rõ ràng; ít state chung | Đổi tòa/tháng phải giữ qua URL; thêm mục menu hoặc thanh phụ | Khi các nhóm có quyền khác nhau (BQT chỉ thấy tổng quan) |
| **C. Danh sách – chi tiết hai cột** (máy tính: chi tiết bên phải; điện thoại: chi tiết mở thành trang hoặc ngăn kéo) | Đúng mẫu thao tác "chọn một dòng rồi làm việc"; không phải cuộn tìm phần chi tiết | Tốn công nhất cho trang lớn; cần quản lý focus khi mở/đóng | `IncidentPage`, `ResidencyPage`, `FeeBatchPage`, `AccountAdminPage` |
| **D. Thanh "nhảy tới mục" cố định** (anchor link tới `#kpi-h`, `#fin-h`… đã có id) | Rẻ nhất; không đổi cấu trúc, không hỏng e2e | Trang vẫn dài; chỉ đỡ phần "tìm" | Giải pháp tạm trước buổi bảo vệ |
| **E. Thu gọn bằng `<details>` hoặc nút "Thêm"** | Rất rẻ; tốt cho bảng phụ (T4) | Ẩn quá nhiều thì khó tìm | Bảng phụ, phần giải thích |
| **F. Biểu mẫu vào hộp thoại** (Dialog đã có, `ui/dialog.tsx:4`) | Danh sách luôn ở màn đầu | Biểu mẫu dài trên điện thoại vẫn phải cuộn trong hộp thoại | Biểu mẫu ngắn: thay đồng hồ, đăng ký xe |

**Khuyến nghị mặc định:**
- `/analytics`: **A**, 3 tab "Tổng quan · Từng căn · Xu hướng". Tab dùng query `?tab=` để không đổi route và phân quyền.
  BQT chỉ thấy tab "Tổng quan"; CSKH chỉ có "Phản ánh". Thanh tab cố định dưới thanh trên cùng; trên điện thoại cuộn
  ngang, mỗi tab cao tối thiểu 48 px (giống `min-h-12` đang dùng).
- Trang nghiệp vụ danh sách–chi tiết (`IncidentPage`, `ResidencyPage`, `FeeBatchPage`, `MeterPage`): **C** trên máy
  tính. Trên điện thoại giữ chồng dọc nhưng tự cuộn tới và đặt focus vào chi tiết khi chọn một dòng (đã có
  `detailHeading` ref ở `ResidencyPage.tsx:505`, nhân rộng cách này). Làm **Sau** buổi bảo vệ, vì đụng nhiều trang
  nghiệp vụ đã qua e2e.
- Cư dân trên điện thoại: **F** cho các biểu mẫu ngắn (đăng ký xe, tạo QR khách) để danh sách luôn ở màn đầu.
- Trước buổi bảo vệ: chỉ làm A cho `/analytics` và E cho bảng phụ. Phương án D làm dự phòng nếu không kịp A.

### 2.3 Kiểm tác động tới route, phân quyền, e2e

| Hạng mục | Tác động của phương án khuyến nghị | Bằng chứng |
|---|---|---|
| Route | Không thêm route (dùng `?tab=`), `/analytics/units/:id` và `/analytics/guide` giữ nguyên | `App.tsx` |
| Phân quyền | Không đổi API hay grants. Tab chỉ hiện theo `d.access` mà API đã trả (#337) | `AnalyticsPage.tsx:201-208` |
| e2e `demo-analytics.spec.ts` | **Hỏng nếu không sửa cùng PR**: kiểm danh sách "Bảy số liệu chính" có 7 mục (:27), vùng "Căn và tòa cần kiểm tra" (:38), nút ô lưới A-0101 (:42), tức vùng nằm ở tab khác. Sửa: chọn tab trước khi kiểm, đổi 7 thành 4. Lưu ý spec này **đang tự bỏ qua trên CI** (#338), nên phải tự chạy trên staging | `e2e/demo/demo-analytics.spec.ts:17-55` |
| e2e `demo-08.spec.ts` | Chỉ dùng link menu "Cảnh báo bất thường nước", không ảnh hưởng | `:127, :139, :166` |
| `scripts/qa/ui-checks.mjs` | Không kiểm trang phân tích; trang khác không đổi | `:14-125` |
| Test đơn vị | `analytics.test.tsx` kiểm heading "Thu phí và công nợ" (:145), nhãn "Tạm tính" (:274): phải cập nhật | |

---

## 3. Phần 3 — Có nên vẽ biểu đồ kiểu notebook Kaggle?

### 3.1 EDA khác dashboard vận hành ở đâu

| | Phân tích khám phá (EDA, kiểu Kaggle) | Dashboard vận hành |
|---|---|---|
| Người dùng | Người làm dữ liệu, nhóm đồ án, hội đồng | BQL, kế toán, kỹ thuật, cư dân |
| Câu hỏi | "Dữ liệu có hình dạng gì, biến nào liên quan biến nào?" | "Tháng này có gì sai, phải làm gì?" |
| Biểu đồ điển hình | Histogram, boxplot, ma trận tương quan, scatter, PCA, bản đồ điểm (`research/kaggle/notebooks-review-0712.md:13, :39-43`) | Thẻ số có so sánh kỳ trước, đường xu hướng, danh sách ngoại lệ có nút |
| Tần suất | Một lần, khi làm nghiên cứu | Mỗi tháng, mỗi ngày |
| Hỏng khi | Người xem không biết thống kê | Người xem phải tự suy ra kết luận |

Dữ liệu Kaggle là tin rao thuê nhà ở Mỹ, 2018–2019 (`research/kaggle/notebook-analysis-monthly-rental-prediction.md:3, :8`).
Nhóm đã ghi kết luận: notebook dạy cách lập hồ sơ thuộc tính, không dạy vận hành, và phải tự giả lập chuỗi vận hành
(`notebook-analysis…md:60`). Đưa thẳng biểu đồ Kaggle lên web cho BQL là lạc đề: BQL không cần histogram giá thuê.

### 3.2 Phương án (a)–(d)

| Phương án | Đánh giá |
|---|---|
| (a) Đưa EDA vào dashboard web | **Không nên**: làm dashboard dày thêm, đúng vấn đề của Phần 1 |
| (b) Trang "Phân tích" riêng cho BQL/BQT | Đã có dưới dạng Tab "Xu hướng" của `/analytics` và trang "Đánh giá mô hình". Thêm trang thứ ba là trùng |
| (c) Chỉ notebook phụ lục | Đủ cho đồ án, nhưng mất cơ hội cho BQL hiểu vì sao một căn bị coi là "cao" |
| **(d) Kết hợp — khuyến nghị** | Web: giữ dashboard vận hành, thêm **một** biểu đồ phân bố rút từ EDA (§3.4). Notebook `ml/sim/analysis.ipynb`: bổ sung 5–6 biểu đồ EDA cho phụ lục và slide |

### 3.3 Thư viện

- `apps/web/package.json` không có thư viện biểu đồ; 4 biểu đồ đều vẽ tay trong `apps/web/src/ui/charts/` (D-186 chọn
  không dùng recharts). Biểu đồ phân bố ở §3.4 vẽ được bằng SVG theo cùng cách: **không cần gói npm mới**.
- Notebook dùng matplotlib (`ml/sim/build_notebook.py:104`), là gói Python của `ml/sim`, không thuộc ràng buộc npm.
  Không cần seaborn: boxplot, histogram và heatmap tương quan matplotlib đều vẽ được.

### 3.4 Đề xuất cụ thể

- **K1 (Nên, khoảng 0,5 ngày)**: trên trang chi tiết căn và Tab "Từng căn", thêm biểu đồ dạng **dải điểm** "m³ mỗi người
  của các căn giống mình", đánh dấu căn đang xem và vạch mức ở giữa. Biểu đồ trả lời câu "Vì sao căn này bị coi là
  'cao'?". API `/analytics/units/:id` hiện chỉ trả tỷ lệ so với mức ở giữa của nhóm, nên phải thêm mảng giá trị của nhóm
  (không kèm mã căn, theo AC-07).
- **K2 (Nên, khoảng 0,5 ngày)**: notebook thêm các biểu đồ: phân bố m³/người theo loại căn (boxplot); tiêu thụ theo
  diện tích và số người (scatter); mùa vụ (đường trung bình theo tháng trong năm); tương quan thuộc tính (heatmap);
  sự cố chèn sẵn so với cờ đã bắt (ma trận nhầm lẫn). Hiện notebook chỉ có 1 ô vẽ (ô 5, 3 đường).
- **K3 (Sau)**: trang "Đánh giá mô hình" dùng lại hình xuất từ notebook (PNG tĩnh) nếu hội đồng muốn xem trên web.

### 3.5 Tận dụng `ml/eda.py` và `research/kaggle/`

- `ml/eda.py` phân tích dữ liệu khiếu nại NYC 311 (`ml/eda.py:1-4`), chỉ xuất JSON (`:70-71`) để phục vụ phân loại phản
  ánh A1. Không dùng được cho điện nước; có thể dẫn chứng trong luận văn ở phần A1.
- `research/kaggle/`: dùng được **danh mục thuộc tính** (đã áp vào `unit_profile`) và **danh sách lỗi đánh giá** (rò rỉ
  `price_display`, KFold trên cùng tập test, không chia theo thời gian; `notebooks-review-0712.md:39-61`). Danh sách lỗi
  này đáng đưa vào slide như "bài học, bọn em đã tránh". `eda_quick.py` chỉ in số, không vẽ.

---

## 4. Phần 4 — Dữ liệu giả lập: cố định hay thay đổi?

**Trả lời ngắn:** hiện tại là **một bộ dữ liệu cố định do nhóm giả lập, nạp một lần qua seed**. Nhưng các màn hình
**không đọc bộ dữ liệu này như ảnh chụp tĩnh**: chúng truy vấn trực tiếp CSDL mỗi lần mở trang. Vì vậy mọi thao tác
nghiệp vụ mới (nhập chỉ số, ghi thu, phản ánh, đóng cảnh báo) đều làm số đổi theo. Các phần **không** tự đổi gồm: hồ sơ
căn, điện, nhãn sự cố, mô hình dự báo, và ngày "hiện tại" của bộ dữ liệu.

### 4.1 Phân loại nguồn dữ liệu

| Nguồn | Tệp | Vào hệ thống bằng cách nào | Ngày tháng |
|---|---|---|---|
| Seed nền (tòa, căn, tài khoản, cấu hình) | `db/seed/seed.mjs`, `data.mjs`, `cfg-data.mjs` | `npm run seed` | Cố định: `SEED_DATE='2026-01-01'` (`data.mjs:7-8`) |
| Seed demo | `demo-data.mjs`, `demo-rich*.mjs`, `demo-flagship.mjs`, `kb-general*.mjs` | `seed:demo` | Cố định: kỳ `'2026-10'` (`demo-data.mjs:97-101`), `DEMO_TODAY='2026-12-06'` (`demo-rich-data.mjs:6`), kỳ 2026-09…11 (:54-57) |
| Seed online (prod/staging) | `online.mjs` | image `seed` một lần (D-141) | Dùng `new Date()` lúc chạy (`online.mjs:31`) |
| **Dữ liệu giả lập phân tích** | `ml/sim/gen_ops.py` → `ml/sim/out/*.csv` → `db/seed/sim.mjs` | `seed:demo` gọi `sim.mjs` | Cố định: `SEED=20261207`, `AS_OF=2026-12-07`, kỳ 2024-11…2026-11 (`gen_ops.py:30-36`) |
| Cờ A3 của dữ liệu giả lập | `db/seed/sim-a3.mjs` (bản JS của luật `rules.ts`) | tính lúc seed, không cần server | Theo kỳ của CSV |
| Dữ liệu huấn luyện ML | `ml/gen_synthetic.py` (phản ánh, `SEED=20261206`), `ml/dataset/`, `ml/water_forecast/` | Huấn luyện ngoài app; kết quả là JSON hoặc mã sinh | Cố định |
| Dataset mở | `research/kaggle/` (chỉ ghi chú và script), NYC 311 (`ml/eda.py`, dữ liệu thô bị git-ignore) | Không vào app | — |
| **Số liệu cứng trong frontend** | `features/model-eval/analytics-metrics.json` (xuất từ notebook, `ml/sim/build_notebook.py:658, :695`), `metrics.json`, `assistant-*.json` | Import tĩnh, hiện trên "Đánh giá mô hình" (`ModelEvalPage.tsx:5, :368`) | Cố định đến khi chạy lại notebook và commit |
| Fixture test | `features/analytics/fixtures.ts` | Chỉ test dùng (`analytics.test.tsx:7`), không vào bản build | — |

### 4.2 Mỗi màn hình lấy số từ đâu, có tự cập nhật không

| Màn hình / số | Nguồn | Tự cập nhật khi có giao dịch mới? |
|---|---|---|
| Nước theo căn, theo tòa, lưới căn, so với tháng trước, nhóm căn giống nhau | `meter_reading` qua `WaterSeriesReader` (`analytics.data.ts:159-172`), tính lúc gọi API | **Có**: nhập chỉ số mới → số đổi. Kỳ chưa khóa hiện "Tạm tính" (#337) |
| Tỷ lệ thu, còn nợ, tuổi nợ | `v_analytics_receivable_period` trên `v_receivable_balance` (`analytics.service.ts:180`) | **Có**: ghi thu hay thanh toán QR → đổi ngay |
| Phiếu quá hạn, phản ánh theo tháng | `v_report_ticket_open` (:218), `v_analytics_ticket_month` (:225) trên `ticket` | **Có** |
| Cảnh báo đang mở, Căn cần kiểm tra | `v_analytics_flag` trên `anomaly_flag` (:245) | **Có khi có cờ mới**, nhưng cờ chỉ sinh khi bấm "Chạy" (`RunPanel.tsx:34` → `POST /ai/a3/run`, `anomaly.controller.ts:54`). **Không có job tự chạy** (scheduler chỉ có ở amn, mnt, ntf) |
| Gợi ý "căn trống dùng nước", "lệch nhóm" | API tính lúc gọi, không lưu cờ | Có |
| Điện | `elec_reading_sim` (`analytics.service.ts:303`) | **Không**: chỉ seed ghi bảng này, không có màn nhập điện |
| Thuộc tính căn (phòng ngủ, số người ở, hướng…) | `unit_profile` qua `v_analytics_unit` | **Không**: chỉ seed ghi. "Số người ở" không theo hồ sơ cư trú, nên chuyển đến hay chuyển đi không làm đổi nhóm căn giống nhau |
| Dự báo nước | Hằng số `WATER_MODEL` sinh từ `train_monthly.py` (`apps/api/src/modules/ai/forecast/water-model.ts:1-4`), áp lên kỳ đã khóa | Có cho đầu vào (kỳ mới); **mô hình thì không** |
| Trang chủ các vai trò | API trực tiếp (`dashboard/data.ts:78-222`) | Có |
| "Đánh giá mô hình", "Kết quả phân tích dữ liệu vận hành" | JSON tĩnh | **Không** |
| Quét QR ra vào | Nhật ký chốt (`GateLogPage`) | Có, nhưng **không lên dashboard phân tích nào** |

### 4.3 Ngày tháng và chuyện "đứng" sau 3–6 tháng

- Seed dùng ngày cố định (§4.1). Kỳ mới nhất của dữ liệu phân tích là **11/2026**.
- Trang tổng quan chọn mặc định **kỳ đã khóa mới nhất có số liệu** (`analytics.data.ts:88-96`); không kỳ nào có số thì
  trả 422 `PERIOD_NO_READINGS` (`analytics.service.ts:133-135`).
- Hệ quả: tới 03/2027 mà không ai nhập chỉ số, dashboard **vẫn hiện tháng 11/2026 như tháng mới nhất, không có cảnh báo
  số liệu cũ**. Không trống, nhưng gây hiểu lầm. Nếu có người mở kỳ 12/2026 và nhập vài chỉ số mà chưa khóa, kỳ đó hiện
  "Tạm tính" khi chọn tay, còn mặc định vẫn là 11/2026.
- `DEMO_TODAY` cố định giúp e2e ổn định (trạng thái quá hạn không phụ thuộc đồng hồ máy). Đổi sang ngày tương đối sẽ
  làm lệch DEMO-01…09.

### 4.4 Mô hình có được huấn luyện lại không

| Mô hình | Hiện trạng | Đề xuất |
|---|---|---|
| A3 phát hiện bất thường | Không phải mô hình học: là luật thống kê với ngưỡng cấu hình (`ai.a3.*`). Chạy theo yêu cầu. Kết luận "đúng/sai" của Kỹ thuật được lưu | **Nên**: chạy A3 tự động sau khi BQL duyệt khóa kỳ (dùng `JobScheduler` sẵn có). **Sau**: báo cáo độ chính xác theo kết luận thật mỗi quý để chỉnh ngưỡng (người duyệt) |
| Dự báo nước | Huấn luyện ngoài app một lần, biên dịch thành hằng số TS | **Sau**: huấn luyện lại theo quý bằng script cho kết quả xác định, qua PR có người duyệt. Không tự huấn luyện trong app, để giữ khả năng kiểm và quay lui |
| Phân loại phản ánh, trợ lý (A1, A2) | Có đường huấn luyện lại cho mô hình ý định của trợ lý (`assistant.controller.ts:191-200`); phân loại phản ánh huấn luyện ngoài app | Giữ nguyên |

### 4.5 Vòng đời dữ liệu khi vận hành thật (mỗi tháng)

```mermaid
flowchart LR
  subgraph T[Trong tháng]
    R1[Cư dân: phản ánh] --> TK[(ticket + lịch sử trạng thái)]
    R2[Cư dân: thanh toán VietQR] --> PAY[(payment, đối soát webhook)]
    TQ[Thủ quỹ: ghi thu tiền mặt] --> PAY
    G[Bảo vệ: quét QR] --> GL[(nhật ký chốt)]
    CS[CSKH: chuyển đến, chuyển đi] --> RES[(residency)]
  end
  subgraph C[Cuối kỳ]
    KT[Kỹ thuật: nhập chỉ số + ảnh] --> MR[(meter_reading)]
    MR --> LK[Kế toán đề nghị khóa, BQL duyệt khóa kỳ]
    LK --> FB[Kế toán lập lô phí, BQL duyệt, phát hành]
    FB --> RCV[(fee_bill, phải thu)]
    LK --> A3[A3 chạy luật trên kỳ vừa khóa]
    A3 --> FL[(anomaly_flag)]
  end
  FL --> BQL1[BQL: Căn cần kiểm tra, tạo phiếu]
  BQL1 --> TK
  FL --> KT2[Kỹ thuật: đóng cảnh báo kèm kết luận]
  RCV --> V1[v_analytics_receivable_period]
  PAY --> V1
  TK --> V2[v_analytics_ticket_month]
  MR --> V3[Chuỗi nước theo căn, tòa]
  V1 --> D[Tổng quan vận hành: BQL, Kế toán, BQT]
  V2 --> D
  V3 --> D
  FL --> D
  V3 --> MU[Điện nước của tôi: Cư dân]
  RCV --> MU
  RES -. hiện chưa nối .-> UP[(unit_profile: số người ở)]
  GL -. chưa lên dashboard .-> D
```

Hai chỗ đứt khi vận hành thật (đường nét đứt): **số người ở trong `unit_profile` không lấy từ hồ sơ cư trú**, và **điện
không có đường nhập**. Ở Việt Nam, điện thường do EVN thu trực tiếp từng hộ nên BQL không có số. Vì vậy thẻ điện nên ghi
rõ "mô phỏng" (đang ghi) và chỉ hiện khi kỳ có dữ liệu.

### 4.6 Cách trình diễn dữ liệu "sống" khi bảo vệ

| Cách | Làm gì | Công sức | Rủi ro | Khuyến nghị |
|---|---|---|---|---|---|
| **P0. Thao tác thật trước mặt hội đồng** | (1) Thủ quỹ ghi thu cho một căn còn nợ → mở lại Tổng quan, tỷ lệ thu tăng, tổng nợ giảm. (2) Cư dân tạo phản ánh → CSKH "Phản ánh theo tháng" tăng 1. (3) Kỹ thuật đóng cảnh báo A-0101 → "Cảnh báo đang mở" giảm 1. Kèm câu nói: "bộ dữ liệu nền là giả lập, nhưng mọi số đều tính trực tiếp từ giao dịch" | 0 code; khoảng 1 giờ thêm vào kịch bản và diễn tập | Thấp | **Ngay** |
| **P1. Nhãn độ mới của số liệu** | Đầu trang ghi "Số liệu mới nhất: tháng 11/2026 (đã khóa sổ)"; nếu kỳ đó cũ hơn tháng hiện tại theo `Clock` trên 2 tháng thì báo "Chưa có số liệu tháng mới, kiểm tra việc nhập chỉ số" | 2–3 giờ (API đã có `periods`, UI thêm 1 dòng) | Thấp | **Ngay** |
| **P2. Script "sang tháng mới"** | Mở rộng `gen_ops.py` sinh kỳ 12/2026 cho 120 căn từ trạng thái cuối; loader chỉ chạy trên staging hoặc local (có chặn prod giống `online-guard.mjs`); khóa kỳ; chạy A3. Demo: chạy script → dashboard chuyển sang tháng 12 | 1–1,5 ngày, cộng diễn tập | Vừa: đụng dữ liệu staging, phải giữ các số đã dùng trong slide | **Nên**, chỉ trên staging |
| **P3. Seed theo ngày tương đối** | Dời mọi kỳ sao cho kỳ cuối = tháng trước của ngày chạy seed | 2–3 ngày; phải sửa `DEMO_TODAY`, các kỳ cố định trong `demo-*.mjs`, CSV, e2e DEMO-01…09 | Cao: e2e đang xanh dựa vào ngày cố định | **Sau** |
| **P4. Lấy số người ở từ hồ sơ cư trú** | View tính `household_size` từ residency đang hiệu lực, `unit_profile` chỉ giữ thuộc tính tĩnh | 0,5–1 ngày; đụng view và nhóm căn giống nhau; đổi số demo | Vừa | **Sau** (ghi hạn chế trong luận văn) |
| **P5. Tự chạy A3 khi khóa kỳ** | Job sau sự kiện duyệt khóa kỳ | 0,5 ngày | Thấp–vừa | **Nên** |

---

## 5. Danh sách việc đề xuất (ưu tiên, công sức)

| Mã | Việc | Ưu tiên | Công sức | Phụ thuộc | Phiên (D-190) |
|---|---|---|---|---|---|
| UX-1 | `/analytics` BQL: 4 thẻ KPI chính, gộp "Điều đáng chú ý" với "Căn cần kiểm tra", bảng của cột chồng thu vào `<details>` (D1, T4–T6) | Ngay | 0,5 ngày | — | xong #342 |
| UX-2 | Component `Tabs` trong `apps/web/src/ui` (tablist ARIA, phím mũi tên, cố định đầu trang, cuộn ngang trên điện thoại) + 3 tab `?tab=` cho `/analytics`; sửa `demo-analytics.spec.ts`, `analytics.test.tsx` | Ngay | 1 ngày | UX-1 | analytics-web |
| UX-3 | Kế toán: KPI và biểu đồ tỷ lệ thu 12 tháng, bỏ danh sách tuổi nợ trong thẻ (D2, T1) | Ngay | 0,5 ngày | UX-1 | analytics-web |
| DATA-1 | Nhãn độ mới số liệu (P1) | Ngay | 2–3 giờ | — | xong #342 |
| DEMO-1 | Thêm P0 vào `docs/plan/kich-ban-demo-gvhd.md` Bước 6b | Ngay | 1 giờ | — | xong #342 |
| UX-4 | Thất thoát dạng đường % có vạch 20% (thay cột chồng) | Nên | 0,5 ngày | UX-2 | analytics-web |
| UX-5 | Thẻ số bấm được → `/debts`, `/tickets` có lọc sẵn | Nên | 0,5 ngày | — | analytics-web |
| UX-6 | CSKH: phản ánh theo tòa và loại, quá hạn theo tòa (D3; mở rộng view) | Nên | 0,5–1 ngày | migration view | analytics-api |
| UX-7 | Trang chủ: bỏ biểu đồ phản ánh của Quản trị hệ thống, BQL thay 3 biểu đồ bằng link "Tổng quan vận hành" (D5) | Nên | 2 giờ | — | home-resident-ux |
| K1 | Dải điểm "m³ mỗi người của các căn giống mình" | Nên | 0,5 ngày | API thêm mảng giá trị nhóm | analytics-api |
| K2 | Notebook thêm 5–6 biểu đồ EDA cho phụ lục và slide | Nên | 0,5 ngày | — | live-data |
| DATA-2 | Tự chạy A3 khi khóa kỳ (P5) | Nên | 0,5 ngày | — | live-data |
| DEMO-2 | Script "sang tháng mới" cho staging (P2) | Nên | 1–1,5 ngày | DATA-2 nên có trước | live-data (chỉ staging) |
| UX-8 | Danh sách–chi tiết hai cột cho `IncidentPage`, `ResidencyPage`, `FeeBatchPage`, `MeterPage`, `AccountAdminPage` | Sau | 3–4 ngày | UX-2 | sau bảo vệ |
| UX-9 | Biểu mẫu ngắn của cư dân vào hộp thoại (xe, QR khách) | Sau | 1 ngày | — | home-resident-ux |
| UX-10 | Gộp `/water-forecast` vào tab "Xu hướng" | Sau | 0,5 ngày | UX-2 | sau bảo vệ |
| UX-11 | Dễ đọc số và chữ trên `/analytics` (cỡ chữ, định dạng số, nhãn trục), thêm sau bản phân tích | Ngay | 2–3 giờ | UX-1 | analytics-web |
| DATA-3 | Số người ở lấy từ hồ sơ cư trú (P4) | Sau | 0,5–1 ngày | — | sau bảo vệ |
| DATA-4 | Seed theo ngày tương đối (P3) | Sau | 2–3 ngày | — | sau bảo vệ |
| DATA-5 | Huấn luyện lại dự báo theo quý qua PR | Sau | 1 ngày | — | sau bảo vệ |

Tổng nhóm **Ngay** khoảng 2,5 ngày công. Cả nhóm Ngay nằm trong `apps/web` và một tài liệu, không đổi API hay migration
(DATA-1 dùng `periods` mà API đã trả).

---

## 6. Rủi ro và giới hạn của bản đánh giá

- Chưa mở staging thật: nhận xét bố cục dựa trên mã nguồn và ảnh dữ liệu mẫu cùng số liệu.
- Các trang nghiệp vụ dài mới được rà đến mức heading và khối, chưa đo chiều cao thật trên điện thoại.
- Câu "bảng phụ dưới cột chồng luôn hiện" dựa trên `StackedBar.tsx:136` và ảnh `01-…`, chưa xem trên trình duyệt thật.
- Ước lượng công sức tính cho một phiên Claude có CI; chưa tính thời gian diễn tập lại kịch bản.

## 7. Câu hỏi cho người dùng (gom theo ưu tiên, mỗi câu có mặc định)

**Ưu tiên 1 (quyết định việc làm trước buổi bảo vệ):**
1. Làm nhóm **Ngay** (UX-1…3, DATA-1, DEMO-1, khoảng 2,5 ngày) trước buổi bảo vệ, hay giữ nguyên giao diện đã chụp ảnh
   và diễn tập? **Mặc định:** làm UX-1, DATA-1, DEMO-1 (khoảng 1 ngày, rủi ro thấp). UX-2 và UX-3 chỉ làm nếu còn ít nhất
   2 ngày trước lần diễn tập cuối, vì phải chụp lại ảnh và sửa kịch bản 6b.
2. Điều hướng cho `/analytics`: tab cố định có `?tab=` (A) hay trang con (B)? **Mặc định:** A.

**Ưu tiên 2 (trong tuần bảo vệ):**
3. Có làm script "sang tháng mới" trên staging (P2, khoảng 1,5 ngày) để demo dữ liệu sống, hay chỉ dùng thao tác thật
   (P0)? **Mặc định:** chỉ P0; P2 để sau.
4. Biểu đồ phân bố "căn giống mình" (K1) lên web, hay chỉ ở notebook? **Mặc định:** web (0,5 ngày), vì trả lời câu hội
   đồng hay hỏi "vì sao căn này là cao".

**Ưu tiên 3 (hướng phát triển, ghi vào luận văn):**
5. Ghi P3 (seed tương đối), P4 (số người ở từ cư trú), DATA-5 (huấn luyện lại theo quý) là hướng phát triển, không làm
   trong đồ án? **Mặc định:** có.

D-189 chốt câu 1 (làm UX-1, DATA-1, DEMO-1). D-190 (07/12/2026) chốt phần còn lại: câu 2 = A (tab `?tab=`), câu 3 = làm P2
(DEMO-2) chỉ trên staging, câu 4 = K1 lên web, câu 5 = có (UX-8, UX-10, DATA-3/4/5 để sau bảo vệ). Cột "Phiên" ở §5 ghi
phiên làm từng việc.

## Checkpoint
- Xong: rà dashboard theo 9 vai trò, các trang dài, so sánh EDA với dashboard vận hành, nguồn và vòng đời dữ liệu, đề
  xuất xếp theo ưu tiên (§5).
- Quyết định: D-189 (07/12) duyệt UX-1, DATA-1, DEMO-1 để làm trước buổi bảo vệ; các mục khác vẫn là PROPOSAL, §7 câu 2–5 còn mở.
- Câu hỏi mở: §7 (5 câu).
- Tiếp: người dùng duyệt §7 → tách UX-1/DATA-1/DEMO-1 thành một PR `apps/web` + kịch bản; chạy lại `demo-analytics`
  bằng tay trên staging sau khi reset và seed.
