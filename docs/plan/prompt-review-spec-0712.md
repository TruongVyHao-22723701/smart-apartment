# Prompt bước 1 cho Claude Code: tự đọc nguồn gốc, rà soát và làm chi tiết spec (07/12/2026)

> Mở một phiên Claude Code mới trong `E:\SmartApartment` và gõ: "Đọc docs/plan/prompt-review-spec-0712.md và làm theo."
> Làm xong bước này mới chạy bước 2: `docs/plan/prompt-pivot-gvhd-0712.md`.

---

## Mục đích
Một phiên Claude khác (claude.ai) đã đọc Kaggle và tìm nguồn trên Internet, rồi soạn 3 tài liệu: spec chỉ số/dashboard, khảo sát nguồn dữ liệu, prompt triển khai. Nhóm muốn **bạn đọc độc lập từ nguồn gốc** và kiểm tra lại. Cụ thể:
1. Spec và prompt có hiểu đúng ý GVHD không?
2. Có chỗ nào sai so với dữ liệu thật hoặc schema thật không?
3. Làm spec **chi tiết, trực quan, cụ thể, rõ ràng hơn** để nhóm triển khai và thuyết trình được ngay hôm nay.

Đừng mặc định tài liệu cũ đúng. Thấy sai thì nói thẳng, kèm bằng chứng.

## 1. Đọc nguồn gốc TRƯỚC (theo thứ tự)
1. `docs/plan/gvhd-feedback-0612.md`: **nguyên văn góp ý GVHD**. Đây là chuẩn để đối chiếu mọi thứ.
2. **Dữ liệu Kaggle thô** trong `research/kaggle/data/` (nhóm tải về):
   - Apartment Rent Data (link GVHD): CSV `sep=";"`, `encoding="cp1252"`.
   - Property Service Dataset (nếu có).
   - **Code của người khác trên Kaggle (7 notebook ở tab Code của dataset):**
     - Bản tổng hợp do phiên Claude trên claude.ai đọc qua trình duyệt: `research/kaggle/notebooks-review-0712.md`, gồm từng notebook làm gì, kết quả, lỗi, và kỹ thuật áp dụng được.
     - **Code gốc:** nếu máy có Kaggle API token (`~/.kaggle/kaggle.json` hoặc biến `KAGGLE_USERNAME`/`KAGGLE_KEY`) và lệnh `kaggle` có sẵn, chạy `kaggle kernels pull <ref> -p research/kaggle/notebooks/` cho từng `<ref>` trong bảng 1 của tệp tổng hợp, rồi **tự đọc code** và đối chiếu với bản tổng hợp. Nếu không có token, đọc các `.ipynb` nhóm tải tay trong `research/kaggle/notebooks/`. Không có cả hai thì dựa vào bản tổng hợp và ghi rõ "chưa đọc code gốc".
     - WebFetch **không** đọc được nội dung notebook Kaggle: trang dựng bằng JavaScript, chỉ trả về tiêu đề. Đừng thử nhiều lần.

   Tự chạy khảo sát nhanh bằng Python/pandas: số dòng, cột, kiểu, % thiếu, phân bố các cột chính, giá trị `amenities` phổ biến. Lưu kết quả và script vào `research/kaggle/eda-quick-0712.md` và `research/kaggle/eda_quick.py`.
   - Thiếu tệp thì liệt kê tệp còn thiếu và **dừng hỏi nhóm**. Không tự cào Kaggle: trang Kaggle cần JavaScript và đăng nhập, WebFetch chỉ lấy được tiêu đề.
   - Thiếu pandas thì báo nhóm, không tự cài package nếu `AGENTS.md` không cho phép.
3. Trang Kaggle và nguồn web: được dùng WebFetch/WebSearch để **kiểm chứng** các khẳng định trong `research/data-sources-0712.md` (ví dụ mô tả K-apt, NYC HPD, Property Service Dataset). Nguồn nào không kiểm được thì ghi "chưa kiểm chứng".
4. Repo: `docs/plan/STATE.md`, `docs/plan/qa-prod-0612.md`, `docs/plan/audit-gvhd-0612.md`, migration (`auth_iam`, `res_unit`, `mtr_metering`, `ai_anomaly_flag`, `ops_report_views`, `pay_*`, `tkt_ticket`), `apps/api/src/modules/ai/anomaly`, `#288` (`ai/forecast`, `ml/`), thư viện biểu đồ trong `apps/web/package.json`.

## 2. Sau đó mới đọc tài liệu cần rà soát
- `docs/plan/kpi-dashboard-spec-0712.md`: spec chỉ số, màn hình, vai trò (**đối tượng rà soát chính**).
- `research/kaggle/notebook-analysis-monthly-rental-prediction.md`, `research/kaggle/kaggle-survey-0712.md`, `research/data-sources-0712.md`.
- `docs/plan/prompt-pivot-gvhd-0712.md`: prompt bước 2.

## 3. Rà soát: viết `docs/plan/review-spec-0712.md`
**A. Đối chiếu ý GVHD.** Bảng: *từng ý trong `gvhd-feedback-0612.md`* → *spec đã đáp ứng ở đâu* → *đủ / thiếu / hiểu sai* → *đề xuất sửa*. Đặc biệt kiểm:
- "tập hợp toàn diện thuộc tính, khía cạnh căn bản, vị trí, địa chỉ" đã được cụ thể hóa thành danh sách thuộc tính có kiểu dữ liệu chưa?
- "tham khảo code Kaggle để áp dụng vào bài làm" đã có chỗ áp dụng **cụ thể** (đoạn code nào → dùng ở đâu) chưa?
- "điện nước tháng này so với các chu kì khác" và "BQL xem dashboard tổng quan" đã đủ rõ để code chưa?

**B. Đối chiếu dữ liệu và schema thật.** Mọi công thức, bảng, view trong spec: có tồn tại không, tên đúng không, tính được từ dữ liệu hiện có không. Liệt kê chỗ sai kèm file và dòng.

**C. Kiểm chứng phân tích Kaggle.** So bản phân tích notebook (cả `notebooks-review-0712.md`) với dữ liệu thô bạn tự chạy và với code gốc nếu có. Đúng hay sai ở đâu? Có insight nào bị bỏ sót? Kỹ thuật nào trong mục 4 của bản tổng hợp **thật sự nên áp dụng** hôm nay, kỹ thuật nào bỏ? Viết thành câu trả lời cho ý GVHD: *"phân tích code của người ta xem người ta phân tích cái gì → kết luận mình cần xây gì"*.

**D. Chỗ còn mơ hồ, chung chung.** Liệt kê từng chỗ, kèm đề xuất cụ thể thay thế.

## 4. Làm chi tiết và trực quan: cập nhật thẳng `docs/plan/kpi-dashboard-spec-0712.md`
Nâng spec lên mức nhóm code và thuyết trình được ngay. Bổ sung:
1. **Từ điển dữ liệu giả lập:** từng bảng/CSV (dự án, tòa, căn, cư dân rút gọn, chỉ số điện/nước theo kỳ, phí và thanh toán, phản ánh, nhãn bất thường). Mỗi cột ghi tên, kiểu, đơn vị, miền giá trị, phân phối sinh (kèm tham số), nguồn tham khảo (Kaggle/repo/giả định). Thêm **5 dòng mẫu** cho mỗi bảng.
2. **Ví dụ tính tay có số:** một căn cụ thể, ví dụ A-1204: chuỗi 13 kỳ nước → tính U2, U3, U4, U5 → luật nào bắn → câu giải thích cư dân thấy. Một tòa: tính thất thoát U7.
3. **Wireframe từng màn**, theo vai trò "phải có" (BQL tổng quan, chi tiết căn, Kỹ thuật, Cư dân "Điện nước của tôi"): khung ASCII hoặc Mermaid, ghi rõ vị trí từng thẻ KPI/biểu đồ, loại biểu đồ, trục, màu cảnh báo, tương tác (bấm vào đâu đi đâu). Các vai trò "nên có" thì liệt kê widget.
4. **Sơ đồ luồng dữ liệu** (Mermaid): script sinh → CSV → seed DB → view/API chỉ số → dashboard. Kèm: luồng cờ bất thường → phiếu → đóng cờ → đo precision.
5. **Đặc tả API/view:** tên endpoint hoặc view, tham số (kỳ, tòa, căn), cột trả về, quyền theo vai trò (dựa trên `role_assignment`).
6. **Tiêu chí chấp nhận (acceptance criteria)** cho từng màn và từng chỉ số "phải có", viết được thành test e2e.
7. **Kịch bản demo có số liệu thật của dữ liệu giả lập:** bấm gì, thấy con số nào, nói câu gì. 5–7 phút.
8. Theo `AGENTS.md` § Documents and diagrams cho phần sơ đồ. Nếu nhóm cần hình đẹp cho slide thì dùng `diagram-design`.

## 5. Sửa prompt bước 2 nếu cần
Sau rà soát, nếu `docs/plan/prompt-pivot-gvhd-0712.md` còn chỗ thiếu, sai hoặc thừa, sửa thẳng. Ghi các thay đổi ở cuối `review-spec-0712.md` (mục "Đã sửa prompt bước 2").

## 6. Ràng buộc
- Phiên này **không sửa code, migration, seed**. Chỉ tạo/sửa tài liệu và script khảo sát dữ liệu trong `research/kaggle/`.
- Câu hỏi cho nhóm: chỉ hỏi những câu ảnh hưởng quyết định, gom theo mức ưu tiên, câu nào cũng có mặc định (theo "Selective Grill Me" trong `CLAUDE.md`).
- Kết thúc: tóm tắt trong chat ≤ 15 dòng gồm (1) 3–5 chỗ sai/thiếu quan trọng nhất đã sửa, (2) câu hỏi cần nhóm trả lời, (3) có cần sửa prompt bước 2 không.
- Đề xuất mới ghi PROPOSAL. Quyết định đã chốt ghi D-xxx bằng `decision-log-keeper`.
