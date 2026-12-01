# Bàn giao: tài liệu RC 04/12 (nhánh `claude/rc-docs-d1825c`)

01/12/2026 · bàn giao vì ngữ cảnh ≥ 250k (D-119).

## Đề bài (từ coordinator)
(1) Kiểm kê phụ lục pháp lý, bảng FR → test, quyển báo cáo. (2) `docs/reports/fr-test-matrix-v0.1.md`: mỗi FR → test thực
trên `main`, trạng thái (có / một phần / chưa có / cắt D-117); chỉ ghi test đã mở và xác nhận; nêu test không chạy CI.
(3) `docs/reports/rc-docs-inventory-v0.1.md`: phụ lục pháp lý và quyển đang có gì, thiếu gì, thứ tự làm trước 04/12, câu
hỏi cần người dùng chốt. **Chưa viết quyển.** Luật VN: nguồn chính thống + kiểm hiệu lực; không gắn APPROVED; tiếng Việt;
`trace_lint.py docs` 0 ERROR; mở PR điền đủ mẫu; **KHÔNG tự merge** (coordinator merge); không gửi tin nhắn báo cáo cho
coordinator; kết thúc bằng báo cáo ≤ 400 ký tự mở đầu bằng link PR.

## Trạng thái
- (2) đã sinh, đủ 146 FR; trích dẫn đã kiểm bằng script. Mã kiểm: `534d109`; CI `ci` 46609820929 và `e2e` 46609820687 xanh.
- (1), (3) chưa viết; dữ kiện nằm bên dưới. Chưa mở PR. `session-retro` chưa chạy.

## Việc còn lại
1. Soát tay vài dòng «Có test» trích dẫn mỏng (đọc AC + thân ca), hạ «Một phần» nếu thiếu vế, sửa bảng tổng hợp §3:
   TKT-02, TKT-06, EMG-02, FEE-03, FEE-04, FEE-06, AMN-02, QR-04, QR-06, AI-09 (scout tự ghi không kiểm bằng tài khoản
   căn A), AI-11, AI-13, PAY-03, MTR-07. Sửa xong ghi vào §1 là đã soát những dòng nào.
2. Viết `docs/reports/rc-docs-inventory-v0.1.md`. 3. `scripts/check.ps1`, commit, PR, xóa tệp này + dòng bàn giao ở STATE,
   chạy `session-retro`.

## Dữ kiện cho inventory — phụ lục pháp lý
**Trong repo:** chưa có tệp phụ lục. Rải rác: `docs/plan/fable-review-13-11.md` T7, A6, A7, Q7; D-136 Q7 (đóng A09: Luật
91/2025 + NĐ 356/2025, không tuyên bố tuân thủ); A27, A28, A29; `docs/audit/02-traceability.md` C7–C9, §4 (nguồn thứ cấp);
`docs/requirements/change-request-cr-001-v0.1.md` dòng 100–112; `research/proposal/de-xuat-pham-vi-v1.md` 127–136.
**Lệch:** SRS dòng 337 (NFR-04), 359 (C-6), 397 (SR-06) và `security-design-v0.1.md:269` còn ghi «chưa chọn luật», trái D-136
(SRS đã duyệt ⇒ cần CR). AF-028/AQ-11 (quyền yêu cầu xóa vs nhật ký chỉ-thêm) còn mở.

**Kiểm 01/12/2026.** [M] = đã mở trang; [T] = chỉ thấy trong kết quả tìm kiếm trên miền chính thống, chưa mở. Không trang nào
đã mở hiển thị «tình trạng hiệu lực», và chưa đọc toàn văn.
- [T] Luật 91/2025/QH15, ban hành 26/06/2025, hiệu lực 01/01/2026 (tóm tắt tìm kiếm ghi vbpl.vn còn hiệu lực):
  https://vanban.chinhphu.vn/?pageid=27160&docid=214590 · https://congbao.chinhphu.vn/van-ban/luat-so-91-2025-qh15-45578.htm
- [M] NĐ 356/2025/NĐ-CP, 31/12/2025, hiệu lực 01/01/2026: https://vanban.chinhphu.vn/?pageid=27160&docid=216387
- [T] **Mới:** NĐ 330/2026/NĐ-CP xử phạt an ninh mạng và dữ liệu cá nhân, ký và hiệu lực 19/08/2026:
  https://vanban.chinhphu.vn/?pageid=27160&docid=219266
- [T] Luật An ninh mạng 116/2025/QH15, hiệu lực 01/07/2026: https://congbao.chinhphu.vn/van-ban/luat-so-116-2025-qh15-468678.htm
- [M] TT 145/2025/TT-BTC (định giá nước sạch), 31/12/2025, hiệu lực 15/02/2026: https://vanban.chinhphu.vn/?docid=216468&pageid=27160
- [M] VBHN 79/VBHN-VPQH «hợp nhất Luật Nhà ở», 26/03/2026 (trang không hiện số luật gốc/luật sửa đổi):
  https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-79-vbhn-vpqh-469209.htm . Điều 151–152 vẫn chỉ dẫn thứ cấp.
- [T] TT 05/2024/TT-BXD (https://vanban.chinhphu.vn/?pageid=27160&docid=210819), sửa bởi TT 32/2025 (docid=215947, theo tóm tắt
  là về nhà ở xã hội) và **mới:** TT 08/2026/TT-BXD hiệu lực 15/02/2026 (https://vanban.chinhphu.vn/?docid=216996&pageid=27160).
  Vì vậy 21/VBHN-BXD (01/12/2025) mà rà soát 13/11 dẫn **đã cũ hơn lần sửa này**; bản hợp nhất hiện hành chưa xác định
  (25/VBHN-BXD chưa xác nhận; `moc.gov.vn` lỗi chứng chỉ TLS khi fetch, đừng thử lại). Điều 29–30 Quy chế vẫn thứ cấp.
- [T] **Mới:** Luật 118/2025/QH15 sửa Luật Cư trú 68/2020 và TT 116/2026/TT-BCA, đều hiệu lực 01/07/2026:
  https://congbao.chinhphu.vn/van-ban/thong-tu-so-116-2026-tt-bca-470078.htm (liên quan FR-RES-09, chỉ ghi nhận tạm trú).
- [T] **Mới:** NĐ 254/2026/NĐ-CP hóa đơn, chứng từ điện tử (Luật Quản lý thuế 108/2025/QH15), hiệu lực 01/07/2026:
  https://vanban.chinhphu.vn/?pageid=27160&docid=218689 ; chưa rõ có bãi bỏ NĐ 123/2020, 70/2025 (liên quan nhãn FR-FEE-11).

## Dữ kiện cho inventory — quyển báo cáo
**Chưa có bản thảo** (fable T10). Đã chốt: D-136 Q9 (A backend/dữ liệu/bảo mật; B giao diện/QR/đánh giá AI/kiểm thử; có mục
phương pháp làm việc có AI); D-029 khoa không có rubric, tiêu chí tự định.
**Nguyên liệu:** SRS; `docs/analysis/` (boundary §16 hạn chế, dòng 556–568; process-catalog; success-criteria; a3-evaluation);
ADR + options; `docs/architecture/diagrams/ar-01…08.html`; `docs/models/puml` + `docs/diagrams/svg` (55 tệp);
`docs/design/` (+ dbml); `docs/poc/`; `docs/reports/a1-evaluation-v0.1.md`; `docs/evaluation/` (OCR tổng hợp, kịch bản QR);
`docs/reviews/`; `docs/plan/qa-findings-0312.md`; e2e DEMO-01…08; bảng FR → test; fable §2.E (câu hỏi hội đồng, bảng hạn chế).
**Chưa thấy** (mới grep state-history, qa-findings, `ops/*/README.md`, `docs/` — kiểm lại trước khi khẳng định): biên bản
nghiệm thu DEMO (S13-3; `demo-03-04-qr` tự ghi chưa có), biên bản diễn tập khôi phục (`ops/backup/README.md` §5 còn trống),
số đo NFR-08, buổi thử 5 người SUS (Q11), đo baseline thao tác tay (fable A1), PoC-6 thiết bị thật, slide, bằng chứng phân công.

## Thứ tự đề xuất (PROPOSAL)
02/12 người dùng trả lời câu hỏi + PR nhỏ đưa `admin.test.ts` vào CI → 03/12 diễn tập khôi phục có biên bản, chạy DEMO có
ghi nhận, soát bảng FR → test trước đóng băng → 03–04/12 phụ lục pháp lý 1–2 trang (người dùng đối chiếu văn bản gốc) →
04/12 dàn ý quyển rồi viết chương từ tài liệu có sẵn; CR đồng bộ SRS C-6/NFR-04.

## Câu hỏi cho người dùng (kèm mặc định)
1. Khoa/GVHD có mẫu quyển, số trang, hạn nộp? Phân công D-136 Q9 còn đúng? (mặc định: dàn ý IMRaD kiểu đồ án, giữ Q9).
2. Phụ lục pháp lý chỉ liệt kê + phạm vi áp dụng, không tuyên bố tuân thủ, gồm cả văn bản «Mới» ở trên? (mặc định: có).
3. Duyệt CR sửa SRS NFR-04/C-6/SR-06 theo D-136? (mặc định: có, CR nhỏ).
4. Đưa `admin.test.ts` vào CI trước tối 03/12? (mặc định: có).
5. Buổi thử SUS và đo baseline đã làm chưa? (mặc định: chưa ⇒ ghi hạn chế).
6. Ai chạy diễn tập khôi phục, trên VPS hay máy LAN? (mặc định: LAN nếu chưa có VPS, ghi hạn chế).
