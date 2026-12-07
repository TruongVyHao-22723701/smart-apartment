# CR-012: Phân tích vận hành, dashboard và điện nước của tôi (07/12/2026)

**Trạng thái:** ĐÃ DUYỆT theo D-187 (3), người dùng duyệt 07/12/2026 ("Duyệt mặc định"). Các số hiệu ANL-01…ANL-04 sẽ được gán FR khi đưa vào SRS (sau 08/12, D-188 hoãn cập nhật tài liệu thiết kế).
**Đánh số:** CR-010 nằm ở `docs/requirements/change-request-cr-010-v0.1.md`, CR-011 ở `docs/design/cr-011-adr-asbuilt.md`; grep `CR-012` trước khi tạo chỉ ra `docs/plan/pivot-data-analytics-0712.md`.
**Gốc:** góp ý GVHD 06/12 (`docs/plan/gvhd-feedback-0612.md`); kế hoạch `docs/plan/pivot-data-analytics-0712.md`; đặc tả chi tiết `docs/plan/kpi-dashboard-spec-0712.md` (gọi tắt **spec**).

## 1. Vấn đề
| Nguồn | Nội dung | Nhãn |
|---|---|---|
| GVHD 06/12 | Cần dữ liệu giả lập để phân tích, bộ thuộc tính căn đầy đủ, điện nước tháng này so với các kỳ trước, BQL xem dashboard tổng quan | APPROVED (yêu cầu của người hướng dẫn, nhóm nhận) |
| SRS hiện tại | Có báo cáo (UC-50) và bất thường nước (UC-46), không có dashboard phân tích, không có màn tiêu thụ cho cư dân, không có điện | FACT |
| Schema | `unit` chỉ có tầng, diện tích, loại diện tích, tình trạng ở; `project` chỉ có tên; đồng hồ chỉ có nước | FACT |
| Điện căn hộ ở VN | Thường do EVN ký hợp đồng và thu trực tiếp từng hộ; BQL không lập hóa đơn điện | ASSUMPTION (thực tế phổ biến, chưa dẫn văn bản) |

## 2. Yêu cầu bổ sung
| Số hiệu | Yêu cầu | Vai trò | Tiêu chí chấp nhận |
|---|---|---|---|
| ANL-01 | Hệ thống lưu bộ thuộc tính dự án (mã, tỉnh/thành, phường/xã, địa chỉ, tọa độ, tiện ích chung), tòa (số tầng, năm bàn giao) và căn (loại căn, PN, WC, hướng, vị trí, view, nội thất, chỗ xe, thú cưng, số người ở, tình trạng, giá thuê tham chiếu). Dữ liệu giả lập luôn có nhãn | BQL_HEAD xem; seed ghi | spec §1.1–1.2; AC-09 |
| ANL-02 | BQL xem dashboard tổng quan theo tòa và kỳ: KPI có mốc so sánh (kỳ trước, cùng kỳ năm trước), biểu đồ 24 kỳ kèm dự báo, heatmap tầng × căn, bảng bất thường bấm vào chi tiết căn, thất thoát tổng–nhánh, tạo phiếu kiểm tra từ cờ (không tạo trùng). Không có tên người | BQL_HEAD; TECH xem phần bất thường của tòa được giao | spec §5.1–5.3; AC-01…AC-12 |
| ANL-03 | Cư dân xem điện nước của căn mình: so với kỳ trước, cùng kỳ năm trước, nhóm căn tương tự; hạng thấp/trung bình/cao; một câu giải thích theo mẫu cố định; báo rò rỉ tạo phản ánh có số liệu. Chỉ căn trong phạm vi của mình | RESIDENT (`scope='unit'`) | spec §5.4; AC-13…AC-15 |
| ANL-04 | Điện chỉ dùng để phân tích và cảnh báo: lưu riêng, không đi vào thông báo phí hay công nợ, giao diện ghi "giả lập, không tính phí" | mọi vai trò thấy dashboard | spec §1.5; kiểm không có dòng điện trong thông báo phí |

## 3. Thay đổi
| # | Thay đổi | Chi tiết |
|---|---|---|
| C1 | Schema | Một migration chỉ thêm bảng mới (D-186): `project_profile`, `building_profile`, `unit_profile`, `elec_reading_sim`, `anomaly_flag_ticket`, `sim_anomaly_label`; dòng cấu hình `ai.a3.vacant_m3`, `ai.a3.peer_ratio`. Không sửa bảng cũ |
| C2 | API | `GET /analytics/overview`, `/analytics/building-series`, `/analytics/heatmap`, `/analytics/units/:id`, `/analytics/anomalies`, tạo phiếu từ cờ; `GET /me/usage` (spec §7, sửa ở kế hoạch §E.1) |
| C3 | Giao diện | `/analytics`, `/analytics/units/:id`, `/my-usage`; mở rộng `/anomalies`; 4 component SVG tự viết (D-186) |
| C4 | Dữ liệu | Seed giả lập 120 căn, 24 kỳ, thay phần nước của `demo-rich` (D-187 (2)) |
| C5 | Không đổi | Ngưỡng `ai.a3.*` (D-186); CHECK `anomaly_flag.rule_code` (gợi ý `vacant_usage`, `peer_outlier` không ghi cờ); luồng phí và thanh toán; quyền hiện có, trừ khi phải thêm hành động (khi đó opus review, D-137) |
| C6 | Tài liệu cập nhật sau 08/12 | SRS (gán FR), use case (UC "Xem dashboard vận hành", "Xem điện nước của tôi"), DBML, api-contract, fr-test-matrix |

## 4. Rủi ro
- Dữ liệu giả lập có thể bị hỏi "dựa vào đâu": mọi tham số ghi ASSUMPTION trong notebook, hiệu chỉnh theo thang dữ liệu đồng hồ thật #288.
- Reset DB prod (D-187 (1)): chỉ dữ liệu tổng hợp, có backup trước, staging chạy trước.

**Checkpoint:** done = CR; open = gán FR vào SRS sau 08/12; next = 4 phiên triển khai theo kế hoạch §J.
