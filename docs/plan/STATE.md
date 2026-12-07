# Project state (short) — update at the end of every task

Giữ tệp này ≤ ~30 dòng: chỉ trạng thái hiện tại, bước tiếp và chỗ tìm tài liệu. Khi xong task:
thêm **một dòng** vào đầu `docs/plan/state-history.md` §1 và sửa dòng Phase/Next ở dưới; không thêm nhật ký vào đây.

**Updated:** 07/12/2026 (coordinator, sau D-190) · **Phase:** ĐỔI HƯỚNG GVHD XONG CODE, gồm cả các việc D-190 (#342…#350: tab `/analytics`, Kế toán, thất thoát %, thẻ bấm được, phản ánh theo tòa/loại, dải "căn giống mình", A3 tự chạy khi khóa kỳ, "sang tháng mới" chỉ staging, 5 biểu đồ EDA). Chờ build image + deploy staging → prod và diễn tập; phản biện 08–18/12. Không chạy bộ test cục bộ, CI `checks` là cổng (D-137); đồng bộ main bằng `npm run sync:main -- --push` (D-138, cần Postgres chạy). S20 cắt (D-117).
**Đã trên `main` (01/12):** đến #203: S14-3, S14-4 + S15-1 QR, S16-2 (A1 + gợi ý đội), S17 FAQ, S19 OCR (D-139, ảnh tổng hợp 97/100, mặc định tắt), Web Push (D-135, mặc định tắt), FE BQT/thu–công nợ/quản trị/cư dân, spec DEMO-01…08, sửa menu cư dân + lô phí BQT (#199), cột duyệt chuyển đồ + seed tiện ích/hỏi đáp (#202), CSKH chọn Kỹ thuật theo họ tên (#203, D-140). Spec không có `fixme`/`skip`. Sau đó đến #229 (02/12): hết QA mức Chặn/Cao/Vừa (QA-01, QA-07 đã đóng), DEP-02/03, tài liệu RC, FAQ toàn dự án (D-149), dọn log QR + ảnh đồng hồ 12 tháng (D-153). Quyết định 02/12: D-149…D-164 (DM-09/SEC-09 giữ mã, D-161).
**Online (05/12):** staging `https://staging.sa-chungcu.site` và prod `https://app.sa-chungcu.site` cùng chạy `sha-170cdd6a04b1` (`main` đến #255: QA-50 + L-14; deploy 05/12 trước 18h, prod có backup trước, rollback = `sha-abb37de78d46`). `/api/v1/ready` 200, timer `sa-backup@prod|staging` bật, khôi phục thử prod đạt 2 lần. Thanh toán `PAYMENT_PROVIDER=mock` (SePay Live hoãn, `ops/deploy/README.md` §11). Sơ đồ DIAG-01: #249 (G1–G2), #251 (G6–G8, ERD, kiến trúc), #252 (G3–G5) đã merge. #254 (L-14, D-170) và #255 (DBML đồng bộ, CR-011 PROPOSAL) đã merge và có online.
**QA (`docs/plan/qa-findings-0312.md`):** kiểm thử online 15 luồng, 0 Lỗi; QA-45 đã sửa; còn QA-46…48 (Thấp), QA-49 (dữ liệu demo). **QA-50 (giao đơn vị ngoài làm phiếu kẹt) đã sửa ở #253 (D-169, phương án A, không đổi grants)**; đã có online.
**Next (07/12, sau đổi hướng GVHD, D-186…D-188):** code và tài liệu của `docs/plan/pivot-data-analytics-0712.md` đã merge (#327…#339, bàn giao `docs/plan/handoff-coordinator-0712b.md` §4). Người dùng: backup → reset → seed (base + `seed:demo`) → deploy staging, kiểm AC-01…15 bằng tay, rồi prod (D-141); đặt `SEED_PASSWORD_CUDAN_A0703`/`_B0201` trên VPS nếu muốn 2 cư dân mới; diễn tập `docs/plan/kich-ban-demo-gvhd.md` Bước 6b 2 lần, quay video dự phòng; thêm Slide 24b (`kich-ban-thuyet-trinh-slide.md`). Claude: chụp lại ảnh Kế toán/CSKH/"Tạm tính" sau khi staging có dữ liệu. e2e `demo-analytics` tự bỏ qua trên CI (chưa kiểm dữ liệu thật). Flagship tạm dừng. **Tùy chọn "sang tháng mới" (DEMO-2, chỉ staging, chưa chạy):** `seed-online.sh staging --confirm-synthetic-data=<host> next-month` thêm kỳ 2026-12 mở; đề nghị + duyệt khóa trên giao diện thì A3 tự chạy (`ops/deploy/README.md` §7.3).
Coordinator merge theo D-110 nới bởi D-137; bàn giao: `docs/plan/handoff-coordinator-0512c.md`, `docs/plan/handoff-coordinator-0512b.md` (cách làm việc với VPS).

DEP-02/03 (D-141): đã chạy thật trên VPS 05/12 (prepare → edge → seed online → deploy), hướng dẫn `ops/deploy/README.md`, `docs/plan/huong-dan-deploy-tu-dau.md`.

- DIAG-B (05/12): 54 sơ đồ G3–G5 + PAY-01 ở PR #252, chờ coordinator merge; sau #249/#251 phải lấy `_style.iuml` của `main` và render lại (docs/plan/handoff-diag-b.md).

## Chờ người dùng
- Xác nhận deploy prod `sha-6a6941588f7c`; xóa `/srv/sa/seed-prod.env`, `seed-staging.env` (sau khi cất mật khẩu) và tệp khóa/chứng chỉ trong Downloads;
- Thiết bị thật (`L0B-11`, PoC-6): HTTPS demo, cài PWA, camera/QR trên Android và iPhone, Web Push;
- DR-09 đóng bởi D-167 (PAY-01 VietQR + SePay: PR #238, CR-006 người dùng duyệt 04/12; cấu hình SePay sandbox → Live theo `ops/deploy/README.md` §11, căn demo Live `A-0101` 20.000 đ có trong seed online), DR-16 (chi phí backup), `rc-docs-inventory-v0.1.md` §6 câu 1 (mẫu quyển, hạn nộp); các DR khác đã chốt (`docs/plan/kickoff-review-v0.1.md` §D);
- Buổi thử SUS; `docs/plan/demo-checklist.md` §0 (firewall, Wi-Fi, ổ C).

## Approved / NOT approved
Single source: `AGENTS.md` § Active constraints. Tra một quyết định: `declog.py show D-xxx` hoặc
`declog.py find <từ khóa>` (đặt `PYTHONIOENCODING=utf-8`); không đọc cả `research/decision-log.md`.

## Repo and collaboration
- GitHub: private `TruongVyHao-22723701/smart-apartment`, `main` protected (no force push/deletion), required check `checks`.
- Agents: Claude Code + Codex, cross-review qua nhánh/PR (`AGENTS.md`). Hooks: `git config core.hooksPath .githooks`.
- Kiểm một lệnh: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1`.

## Where things are
SRS `docs/requirements/` · design `docs/design/` · plan `docs/plan/implementation-plan-v0.1.md` · PoC `docs/poc/poc-results-v0.1.md` ·
briefs/queues `docs/handoff/codex/` · reviews `docs/reviews/` · lịch sử tiến độ `docs/plan/state-history.md` ·
decision log `research/decision-log.md` (chỉ qua `declog.py`).

- 05/12 THESIS-01: ch1–8, phụ lục, đặc tả UC-01…50 (ch3) và sequence/ERD (ch4) đã trên `main` (#260–#267); build `python scripts/thesis/build_docx.py`. Còn: 7 `[[TODO]]` ảnh ch6 + kết quả kiểm thử ch7 (phiên `thesis-screens`, nhánh `claude/thesis-screens`), nhật ký tuần 1–7, 13–14 và 3 ghi chú phụ lục cần nhóm; F9 trong Word để có số trang. Bàn giao: `docs/plan/handoff-thesis-coordinator.md`.
