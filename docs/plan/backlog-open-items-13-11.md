# Backlog việc còn mở từ mục "Next / open questions" của PR (13/11/2026)

Nguồn: 50 PR đã merge, quét bởi haiku-scout; chưa đối chiếu `main` (một số mục có thể đã xong). 82 việc, 15 mức Cao.
Ưu tiên: C = Cao (quyền/tiền/PII/FR bắt buộc), T = Trung, Th = Thấp. `ASK` = chờ người dùng quyết.

## Mức Cao
1. PAY: phân bổ thu cho người ở mới khi căn còn nợ cũ (FIFO hay chỉ định), ASK AF-018/AQ-08 — #118, #136
2. PAY: định nghĩa "chưa có thu" khi thay thông báo, bù Dư có có tính không, ASK — #140
3. PAY: đảo/hoàn tiền (tái phân loại Dư có, hoàn từ Dư có khi còn nợ, hình thức và chứng từ) — #159
4. PAY: FR-PAY-18 mục 1, chấp nhận không hoãn thông báo có lý do, ASK — #165
5. PAY: ghi thu S07, queue và phát hành FEE chưa lấy khóa kỳ shared (S08-5 phải sửa ba luồng) — #136
6. PAY: chứng từ `evidence` của phiếu thu chưa có luật đọc (PII) — #164
7. AUTH: khóa cứng `ClosedBqtStepFlag`/`BqtStepFlag`, action `*_bqt` bị từ chối dù cấu hình bật — #136, #137
8. OPS: DEP-02 (VPS, domain, Cloudflare, secrets; người dùng) + opus review trước prod — #92
9. OPS: sao lưu, timer, copy ngoài VPS, drill S13-3 (D-098) — #96
10. Mã QR thô (khách/shipper) lưu trong bảng idempotency đến hết TTL — #151, #155
11. AUTH: quyền `receivable.read_own` cho cư dân (cần opus) — #120
12. OPS: CSP ở Caddyfile demo (H1), L0B-13 kiểm CSP (H2) — #150
13. Opus review đang chờ: #120, #137, #158, #142 (S07 cũng chờ)
14. Config: bộ mặc định Q1–Q7 (#97) và Q1–Q2 (#102), tiền ASK
15. Retention xóa file: opus review bắt buộc, RV-07/RV-08 — #142

## Trung/Thấp theo module (rút gọn)
- **PAY:** bù Dư có và `negative_to_credit` qua API; thông báo cư dân khi điều chỉnh (PII); 409 `ADJUSTMENT_PENDING`/`MANUAL_REQUIRED`; query_timeout 2s gây 500 (kiểm #160); quy tắc 409 thay thông báo, /cancel; `fee.missing_reading_policy`; Low S85-05/07; re-check Medium S85-01/02 (#165); màn ghi thu KE-04/05; nhắc thu 1/7/14 ngày; 409 `PAYMENT_REVERSAL_PENDING`; sửa api §8.6 (CR-A).
- **TKT:** hạn xử lý chờ O-11; web thiếu danh sách nhân viên/căn, UI nhà thầu, báo sự cố khu chung.
- **MNT:** DBML `shift`/`overdue_at`; thiếu endpoint bắt đầu WO và trả kết quả (cần CR); CR-002 on_hold/cancelled; form chọn tòa.
- **AMN:** quota theo căn hay theo người (ASK); AMN-06 hủy theo căn; thông báo cư dân khi bị từ chối; AMN-03 đệm một phía (CR); test hồi quy valid_to.
- **MTR:** Q1/Q3/Q7 (ASK); opus review authz/approval #158; endpoint `/meter-changes` GET/POST; acceptance trên máy thật.
- **OPS:** DEP-03 nạp demo; DR-06…18; CR-005 đánh dấu FR-SIM CUT; `sa_report` NOLOGIN, thiếu báo cáo thất thoát nước (S18) và lượt QR (S14), số giảm bị chặn chưa lưu, 4 Low của #171 (L1 phân quyền BQT+vai chi tiết); CR-A + CI `--strict`; nâng node-pg-migrate cần đồng ý.
- **AI:** RV-01/04/06 chuyển S16; ASK danh sách nhóm ticket, từ khẩn, chọn mô hình.
- **FE:** dark mode, icon, font, license, Capacitor/TWA; consent gói `motion`; PoC-6 iPhone; flaky test focus.
- **Khác:** `request card` thiếu trạng thái requested (CR DBML); SAME_PERSON (RV-06), RV-13, RV-08/11 xác nhận; hạn 168h/10 lượt là ASSUMPTION; cư dân không xem GET /gates; chưa có endpoint từ chối yêu cầu QR; claim mặc định NULL, writer 12 tháng chưa bật; MCP 21K tool.
