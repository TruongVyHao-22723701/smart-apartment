# Prompt cho Claude Code: đổi hướng theo góp ý GVHD (07/12/2026)

> Mở một phiên Claude Code mới trong `E:\SmartApartment` và gõ: "Đọc docs/plan/prompt-pivot-gvhd-0712.md và làm theo."

---

## 0. Bối cảnh
Tối 06/12 nhóm demo prod (`app.sa-chungcu.site`) cho GVHD và buổi đó thất bại: nhiều nghiệp vụ lỗi ngay khi demo. GVHD nhận xét:
1. Nhiều use case nhưng cái nào cũng sơ sài, không có trọng tâm. Đề tài "quản lý chung cư thông minh" vốn quá rộng và sát thực tế.
2. Về "thông minh", hiện chỉ có **QR** là ổn. Trợ lý hỏi đáp chỉ là **rule-based**: nạp vài dòng nội quy, không có tài liệu thô, trả lời nguyên văn quy định, nên không phải RAG. GVHD **chấp nhận để rule-based**, miễn là gọi đúng tên.
3. Việc phải xong **trong hôm nay**:
   - Dùng **dữ liệu giả lập** để phân tích bài toán vận hành chung cư.
   - Xây **bộ thuộc tính căn hộ/dự án đầy đủ**: thuộc tính cơ bản, vị trí, địa chỉ. Tham khảo dataset Kaggle "Apartment Rent Data" và notebook "Monthly Rental Prediction".
   - Đọc code người khác trên Kaggle để xem họ phân tích gì, rồi **kết luận dự án mình cần xây gì**.
   - **Điện nước tháng này so với các kỳ trước.**
   - **BQL xem được dashboard tổng quan.**

Vai trò của bạn: Senior BA / Solution Architect theo `CLAUDE.md` và `AGENTS.md`. Phản biện thẳng thắn. Hôm nay **ít mà chắc**: một câu chuyện dữ liệu chạy trơn tru tốt hơn nhiều chức năng lỗi.

## 1. Đã có sẵn, KHÔNG làm lại
- `docs/plan/gvhd-feedback-0612.md`: **nguyên văn góp ý GVHD**, là chuẩn đối chiếu. Mâu thuẫn thì theo tệp này.
- `docs/plan/review-spec-0712.md`: kết quả rà soát ở bước 1 (`prompt-review-spec-0712.md`). Nếu chưa có tệp này, **dừng lại** và nhắc nhóm chạy bước 1 trước.
- `research/kaggle/notebook-analysis-monthly-rental-prediction.md`: phân tích đầy đủ notebook GVHD đưa (dữ liệu 99.492 dòng × 22 cột, các bước làm sạch/EDA/pipeline, 6 mô hình hồi quy với CatBoost R² 0,81, phân cụm, các lỗi phương pháp, việc nhóm áp dụng được).
- `research/kaggle/kaggle-survey-0712.md`: khảo sát Kaggle. Tìm "Apartment" chỉ ra dữ liệu giá. Dataset gần vận hành nhất là **Property Service Dataset** (mô phỏng, có điện, nước, số người ở, sự cố bảo trì, thời gian xử lý, mức hài lòng, khiếu nại) và **Smart meters in London** (60 notebook về tiêu thụ điện).
- `research/data-sources-0712.md`: khảo sát **mở rộng ngoài Kaggle**. Có dữ liệu điện/nước **thật theo tháng** của các khu chung cư NYCHA (NYC Open Data, CSV), K-apt Hàn Quốc làm hệ thống liên quan (công khai phí quản lý, điện nước từng khu hàng tháng, so sánh với khu tương tự), phản ánh thật NYC HPD, bài báo và tài liệu pháp lý VN cho trợ lý. Chiến lược: **dữ liệu thật để hiệu chỉnh → dữ liệu giả lập theo căn để demo.** File NYCHA **không tải được, bỏ qua**. Chỉ hiệu chỉnh bằng dữ liệu đồng hồ thật đã có trong repo (#288 BDG2/LEAD) và các giả định ghi rõ là PROPOSAL.
- `docs/plan/kpi-dashboard-spec-0712.md`: **bộ chỉ số và logic nghiệp vụ** cho phân tích/dashboard (định nghĩa, công thức, nguồn bảng, ngưỡng). Mục B–E phải bám tệp này. Thấy công thức nào sai so với schema thật thì sửa và ghi lý do.
- Dữ liệu Kaggle tải về ở `research/kaggle/apartments_for_rent_classified_{10K,100K}/` (CSV không commit, `.gitignore` đã có `research/kaggle/**/*.csv`). Khảo sát dữ liệu thô và kiểm code gốc 7 notebook: `research/kaggle/eda-quick-0712.md`, `docs/plan/review-spec-0712.md` §C (dùng thay cho hai tệp tổng hợp khi mâu thuẫn).

## 2. Đọc trong repo (chỉ phần cần)
- `docs/plan/STATE.md`, `docs/plan/qa-prod-0612.md`, `docs/plan/audit-gvhd-0612.md`, `docs/plan/flagship-ai-0612.md`, `docs/plan/kich-ban-demo-gvhd.md`.
- **Đọc schema/code từ `origin/main`** (`git fetch`, `git show origin/main:<path>`): `main` cục bộ của máy nhóm có thể cũ hơn nhiều PR.
- AI hiện có: `apps/api/src/modules/ai/{anomaly,forecast,assistant,a1,control}` (`GET /ai/water-forecast` = U8 đã có, không viết lại), phần dự báo/bất thường nước của #288 (`ai/forecast/**`, `ml/`), migration `20261113150000_ai_anomaly_flag.sql` (zscore/jump/zero_streak/master_loss, `v_report_water_loss`), `20261201090000_ai_kb.sql`.
- Dữ liệu: `20261105100000_mtr_metering.sql` (**chỉ có đồng hồ nước**), `20261031130000_res_unit.sql` (căn chỉ có tầng, diện tích, loại diện tích), `20261113140000_ops_report_views.sql`, `db/seed/*`.

## 3. Việc của phiên này: PHÂN TÍCH VÀ ĐỀ XUẤT, chưa viết code
Viết `docs/plan/pivot-data-analytics-0712.md`:

**A. Kết luận từ Kaggle.** Tóm tắt từ hai tệp ở §1 (không phân tích lại). Chốt câu trả lời cho GVHD: *"Người ta phân tích gì → nhóm cần xây gì"*.

**B. Gap analysis.** So 4 yêu cầu GVHD với hệ thống hiện tại. Mỗi yêu cầu: đã có gì (dẫn file/bảng/view/PR), thiếu gì, lỗi gì. Giải thích vì sao #288 và `anomaly_flag` đã có mà GVHD không thấy trong demo.

**C. Đặc tả dữ liệu giả lập** (script Python, seed cố định, ghi rõ "dữ liệu giả lập" theo D-022; lược đồ tham khảo Property Service Dataset):
- *Dự án/tòa:* tên giả, địa chỉ 2 cấp tỉnh/thành – phường/xã (không còn cấp quận từ 01/07/2025, kiểm lại vbpl.vn), lat/long, số tầng, năm bàn giao, tiện ích chung.
- *Căn hộ* (khung từ 22 cột Kaggle, thêm thuộc tính VN): mã căn, tòa, tầng, vị trí (góc/giữa), hướng, view, loại căn (studio/1PN/2PN/3PN/duplex/shophouse), diện tích thông thủy, số PN, số WC, nội thất, chỗ xe, thú cưng, tình trạng (chủ ở/cho thuê/trống), số người ở, giá thuê tham chiếu.
- *24 tháng điện và nước theo căn:* phụ thuộc số người, diện tích, loại căn; mùa vụ VN (tháng 4–8 điện tăng, tháng Tết giảm); xu hướng và nhiễu. Hiệu chỉnh phân phối theo dữ liệu thật đã có (#288 BDG2/LEAD, London). **Chèn bất thường có nhãn**: rò rỉ, căn trống vẫn tiêu thụ, đồng hồ kẹt về 0, nhập sai chỉ số.
- *Vận hành:* phí/thanh toán (tỷ lệ thu, nợ quá hạn), phản ánh theo nhóm/tháng và thời gian xử lý, mức hài lòng, đặt tiện ích, lượt QR.
- Quy mô (ví dụ 2–3 tòa, 300–600 căn), xuất CSV cho notebook và seed Postgres, cách giữ tất định.
- **Phản biện bắt buộc:** điện căn hộ ở VN thường do EVN thu trực tiếp. Mô hình hóa điện trung thực (chỉ phân tích/cảnh báo, không tính phí): bảng riêng `elec_reading_sim` (spec §1.5), **không** thêm cột `utility` vào `meter` vì `meter_reading.value_m3_x1000` và trigger khóa kỳ gắn với nước và phí. Bám từ điển dữ liệu spec §1 và ví dụ tính tay §4.

**D. Phân tích và học máy** (mỗi bài toán ghi input, output, baseline, mô hình, chỉ số, cách hiển thị). Sửa các lỗi phương pháp của notebook Kaggle: chia train/test **theo thời gian**, có baseline, đo MAE.
1. So sánh theo kỳ: với tháng trước, cùng kỳ năm trước, trung bình 3/6 tháng, nhóm căn tương tự.
2. Bất thường: tái dùng `anomaly_flag` và #288, chấm bằng nhãn đã chèn (precision/recall).
3. Dự báo tiêu thụ tháng tới theo căn và theo tòa.
4. Ước lượng giá thuê tham chiếu theo thuộc tính (học từ notebook Kaggle). Đánh giá nên đưa vào sản phẩm hay chỉ để trong notebook.
5. (Nếu còn giờ) phân cụm căn theo hồ sơ tiêu thụ.
Notebook phân tích chạy được trên CPU (sklearn), không dùng cuML.

**E. Dashboard.**
- *BQL tổng quan:* KPI (số căn, lấp đầy, tỷ lệ thu, tổng nợ, phản ánh mở/quá hạn, tổng điện/nước so với kỳ trước); biểu đồ 24 tháng có đường cùng kỳ; heatmap tầng × căn; top căn bất thường, bấm vào xem chi tiết; thất thoát nước tổng–nhánh; xu hướng phản ánh.
- *Cư dân:* "Điện nước của tôi": so với các kỳ trước và căn tương tự, kèm một câu giải thích.
- `apps/web` **chưa có thư viện biểu đồ**. Mặc định 4 component SVG tự viết (spec §5); thêm `recharts` chỉ khi nhóm chọn (D-133). Wireframe, API, tiêu chí chấp nhận: spec §5, §7, §8. Dữ liệu qua view/API báo cáo, giữ quy tắc không lộ PII của `v_report_*`.

**F. Trợ lý hỏi đáp.** Đổi tên và mô tả cho trung thực ("tra cứu nội quy rule-based"). Hôm nay không đầu tư thêm.

**G. Cắt phạm vi.** Bảng toàn bộ use case, chia: *giữ và làm chắc* / *ẩn khỏi demo* / *bỏ*. Đề xuất **tạm dừng** `flagship-ai-0612` (trung tâm điều phối sự cố) vì lệch hướng GVHD. Ghi rõ phần nào đã làm vẫn tái dùng được.

**H. Lỗi demo phải sửa** (từ `qa-prod-0612.md`): các luồng xuất hiện trong demo mới mà đang lỗi (không có kỳ phí 11/2026, thông báo cá nhân không hiện, dữ liệu e2e sót trên prod, liên hệ BQL "chưa cập nhật", chỉ 1 tài khoản cư dân…). Kèm ước lượng công sửa.

**I. Kịch bản demo 5–7 phút:** BQL mở dashboard → thấy tiêu thụ tòa A tăng bất thường → khoanh ra căn → so với cùng kỳ → tạo phiếu kiểm tra → cư dân xem "điện nước của tôi" → QR làm điểm phụ → mở notebook cho xem phân tích và chỉ số mô hình.

**J. Kế hoạch trong ngày** theo khung giờ, chia cho thành viên nhóm và các phiên Claude Code (`docs/plan/orchestration-v0.1.md`). Đề xuất **chế độ làm gấp hôm nay**: bước quy trình nào được hoãn (review chéo, opus review, cập nhật sơ đồ…). Ghi thành quyết định, nhóm duyệt.

**K. Câu hỏi cho nhóm.** Chỉ hỏi những câu ảnh hưởng quyết định; mỗi câu kèm phương án mặc định.

## 4. Ràng buộc
- Phiên này không sửa code, migration hay seed. Chỉ viết tệp kế hoạch, rồi tóm tắt trong chat ≤ 15 dòng.
- Đề xuất mới ghi PROPOSAL. Khi nhóm chốt thì ghi D-xxx bằng skill `decision-log-keeper`.
- Dẫn chứng bằng đường dẫn tệp hoặc số PR. Không bịa nội dung Kaggle ngoài hai tệp ở §1.
