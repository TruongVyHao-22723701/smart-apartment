# Bàn giao coordinator — tối 04/12/2026

**Mốc:** 22h 05/12/2026 trình bày toàn bộ project (PPT + demo) với GVHD online; phản biện 08–18/12 (STATE ghi "05/12 bảo vệ" là cũ).

**Quyết định mới (đã ghi trên `main` dưới mã D-165/D-166; mã D-141/D-142 ở đây là bản nháp trùng, bỏ):** D-141 (làm ngay SePay sandbox + RAG A2 + AI soạn thông báo,
không dời), D-142 (SePay Live tiền thật có kiểm soát: tài khoản cá nhân MB Bank của thành viên, trần 50.000 đ/intent,
cờ Quản trị HT + audit). Người dùng muốn project thực tế, không demo qua loa.

**Prompt đã soạn (chưa commit, `docs/plan/`):**

- `prompt-audit-expert.md` (A: audit + đối chiếu quy trình BQL chị Lisa Ha trong `research/orginal/` + internet) — đang chạy.
- `prompt-test-cases.md` (C: bộ test case 13 cột cho báo cáo).
- `prompt-pay-sepay.md` (PAY-01: VietQR + webhook SePay + tự gạch nợ, CR-006, opus review, hạn PR 16h 05/12).
- `prompt-ai-rag-notice.md` (AI-01: adapter Gemini 3.8 Flash, RAG A2 + soạn nháp thông báo, CR-007, hạn PR 15h 05/12).

**Việc của coordinator mới:**

1. Commit 4 prompt + D-141/D-142 + tệp này vào PR tài liệu (`claude/prompts-0412`), merge khi CI xanh (D-110). Không commit `docs/plan/prompt-task-008.md` (không phải của session này).
2. Khi người dùng gửi IP VPS (AMD 4, vpssieutoc.vn, Ubuntu 24.04) + domain: hướng dẫn DEP-02/03 theo `ops/deploy/README.md`, thêm mục SePay + Gemini.
3. Làm nháp slide PPT (vấn đề, khảo sát BQL, mục tiêu, kiến trúc, 50 UC/49 làm, AI 4+2 chức năng, thanh toán SePay, kiểm thử, demo, hạn chế, hướng phát triển); cập nhật số liệu từ audit/test case.
4. Theo dõi 4 session, merge lần lượt theo D-138; code freeze 18h 05/12; nhắc quay video dự phòng.

**Người dùng tự làm:** VPS, domain, Cloudflare, tài khoản SePay + liên kết MB Bank (tên khớp CCCD), API key Gemini; secret chỉ vào GitHub Environments/VPS.
